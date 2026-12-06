import * as aws from '@pulumi/aws';
import * as pulumi from '@pulumi/pulumi';

export const SERVER_PORT = 4000;
const CONTAINER_NAME = 'chilltogether-server';

export interface ServerEcsInput {
  region: string;
  availabilityZone: string;
  instanceType: string;
  table: aws.dynamodb.Table;
  imageRef: pulumi.Output<string>;
  youtubeApiKey: pulumi.Output<string> | undefined;
  /** Plain (non-secret) env vars passed to the container, e.g. MUSIC_PROVIDER. */
  extraEnv: Record<string, string>;
  /** Existing EC2 key pair name; when set (with sshAllowedCidr), port 22 is opened for that CIDR. */
  sshKeyName?: string;
  sshAllowedCidr?: string;
}

export interface ServerEcsOutput {
  cluster: aws.ecs.Cluster;
  service: aws.ecs.Service;
  instance: aws.ec2.Instance;
  logGroup: aws.cloudwatch.LogGroup;
}

/**
 * ECS on the EC2 launch type: one t3.micro container instance runs the server task.
 *
 * - Deploys update the task definition (digest-pinned image); ECS stops the old container and
 *   starts the new one on the same instance, so the instance and its public DNS never change.
 * - A failed deploy (container never becomes healthy) is rolled back by the circuit breaker.
 * - Logs go to CloudWatch; shells via ECS Exec / Session Manager, so no SSH is needed.
 * - Port 4000 accepts traffic only from CloudFront (AWS-managed origin-facing prefix list).
 */
export function createServerEcs(args: ServerEcsInput): ServerEcsOutput {
  const name = (suffix: string) => `chilltogether-${suffix}`;

  const cluster = new aws.ecs.Cluster(name('cluster'), {
    name: 'chilltogether',
  });

  const logGroup = new aws.cloudwatch.LogGroup(name('server-logs'), {
    name: '/ecs/chilltogether/server',
    retentionInDays: 7,
  });

  // --- Secret: YouTube API key in SSM Parameter Store, injected by ECS at task start ---
  const youtubeKeyParam = args.youtubeApiKey
    ? new aws.ssm.Parameter(name('youtube-api-key'), {
        name: '/chilltogether/youtube-api-key',
        type: 'SecureString',
        value: args.youtubeApiKey,
      })
    : undefined;

  // --- Task execution role: ECS agent pulls the image, writes logs, reads the secret ---
  const executionRole = new aws.iam.Role(name('task-exec-role'), {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({ Service: 'ecs-tasks.amazonaws.com' }),
  });
  new aws.iam.RolePolicyAttachment(name('task-exec-managed'), {
    role: executionRole.name,
    policyArn: aws.iam.ManagedPolicy.AmazonECSTaskExecutionRolePolicy,
  });
  if (youtubeKeyParam) {
    new aws.iam.RolePolicy(name('task-exec-secrets'), {
      role: executionRole.id,
      policy: pulumi.jsonStringify({
        Version: '2012-10-17',
        Statement: [{ Effect: 'Allow', Action: ['ssm:GetParameters'], Resource: [youtubeKeyParam.arn] }],
      }),
    });
  }

  // --- Task role: what the server code itself may call (DynamoDB + ECS Exec channel) ---
  const taskRole = new aws.iam.Role(name('task-role'), {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({ Service: 'ecs-tasks.amazonaws.com' }),
  });
  new aws.iam.RolePolicy(name('task-policy'), {
    role: taskRole.id,
    policy: pulumi.jsonStringify({
      Version: '2012-10-17',
      Statement: [
        {
          Effect: 'Allow',
          Action: [
            'dynamodb:GetItem',
            'dynamodb:PutItem',
            'dynamodb:DeleteItem',
            'dynamodb:UpdateItem',
            'dynamodb:BatchWriteItem',
            'dynamodb:Query',
          ],
          Resource: [args.table.arn, pulumi.interpolate`${args.table.arn}/index/*`],
        },
        {
          Effect: 'Allow',
          Action: [
            'ssmmessages:CreateControlChannel',
            'ssmmessages:CreateDataChannel',
            'ssmmessages:OpenControlChannel',
            'ssmmessages:OpenDataChannel',
          ],
          Resource: '*',
        },
      ],
    }),
  });

  // --- Container instance role: ECS agent registration + Session Manager ---
  const instanceRole = new aws.iam.Role(name('instance-role'), {
    assumeRolePolicy: aws.iam.assumeRolePolicyForPrincipal({ Service: 'ec2.amazonaws.com' }),
  });
  const instanceRoleAttachments = [
    new aws.iam.RolePolicyAttachment(name('instance-ecs'), {
      role: instanceRole.name,
      policyArn: aws.iam.ManagedPolicy.AmazonEC2ContainerServiceforEC2Role,
    }),
    new aws.iam.RolePolicyAttachment(name('instance-ssm'), {
      role: instanceRole.name,
      policyArn: aws.iam.ManagedPolicy.AmazonSSMManagedInstanceCore,
    }),
  ];
  const instanceProfile = new aws.iam.InstanceProfile(name('instance-profile'), {
    role: instanceRole.name,
  });

  // --- Network: default VPC, CloudFront-only ingress on 4000 ---
  const vpc = aws.ec2.getVpcOutput({ default: true });
  const subnet = aws.ec2.getSubnetOutput({
    vpcId: vpc.id,
    availabilityZone: args.availabilityZone,
    defaultForAz: true,
  });
  const cloudFrontOriginFacing = aws.ec2.getManagedPrefixListOutput({
    name: 'com.amazonaws.global.cloudfront.origin-facing',
  });

  const ingress: aws.types.input.ec2.SecurityGroupIngress[] = [
    {
      description: 'Server port from CloudFront only',
      protocol: 'tcp',
      fromPort: SERVER_PORT,
      toPort: SERVER_PORT,
      prefixListIds: [cloudFrontOriginFacing.id],
    },
  ];
  if (args.sshKeyName && args.sshAllowedCidr) {
    ingress.push({
      description: 'SSH',
      protocol: 'tcp',
      fromPort: 22,
      toPort: 22,
      cidrBlocks: [args.sshAllowedCidr],
    });
  }

  const securityGroup = new aws.ec2.SecurityGroup(name('server-sg'), {
    // EC2 only allows a-zA-Z0-9. _-:/()#,@[]+=&;{}!$* here (no ">").
    description: 'ChillTogether server: port 4000 from CloudFront only',
    vpcId: vpc.id,
    ingress,
    egress: [{ protocol: '-1', fromPort: 0, toPort: 0, cidrBlocks: ['0.0.0.0/0'], ipv6CidrBlocks: ['::/0'] }],
  });

  // --- Container instance (ECS-optimized Amazon Linux 2023) ---
  const ecsAmi = aws.ssm.getParameterOutput({
    name: '/aws/service/ecs/optimized-ami/amazon-linux-2023/recommended/image_id',
  });

  const instance = new aws.ec2.Instance(
    name('ecs-instance'),
    {
      ami: ecsAmi.value,
      instanceType: args.instanceType,
      subnetId: subnet.id,
      associatePublicIpAddress: true,
      vpcSecurityGroupIds: [securityGroup.id],
      iamInstanceProfile: instanceProfile.name,
      keyName: args.sshKeyName,
      userData: pulumi.interpolate`#!/bin/bash
cat >> /etc/ecs/ecs.config <<'EOF'
ECS_CLUSTER=${cluster.name}
ECS_ENABLE_TASK_IAM_ROLE=true
ECS_CONTAINER_STOP_TIMEOUT=10s
EOF
`,
      userDataReplaceOnChange: true,
      // "standard" never bills CPU surplus credits (t3 defaults to "unlimited").
      creditSpecification: { cpuCredits: 'standard' },
      metadataOptions: {
        httpEndpoint: 'enabled',
        httpTokens: 'required',
        // 1 hop: containers can't use the instance role; the server uses its task role instead.
        httpPutResponseHopLimit: 1,
      },
      rootBlockDevice: {
        volumeType: 'gp3',
        encrypted: true,
        deleteOnTermination: true,
      },
      tags: { Name: name('ecs-instance') },
    },
    {
      dependsOn: instanceRoleAttachments,
      // Don't replace the instance just because AWS published a newer ECS-optimized AMI.
      ignoreChanges: ['ami'],
    },
  );

  // --- Task definition: one container, digest-pinned image ---
  const environment = [
    { name: 'PORT', value: String(SERVER_PORT) },
    { name: 'AWS_REGION', value: args.region },
    { name: 'DYNAMODB_TABLE_NAME', value: args.table.name },
    ...Object.entries(args.extraEnv)
      .filter(([, value]) => value !== '')
      .map(([key, value]) => ({ name: key, value })),
    // Bumps when the YouTube key changes, so the new value triggers a redeploy.
    { name: 'CONFIG_REVISION', value: youtubeKeyParam ? pulumi.interpolate`${youtubeKeyParam.version}` : '0' },
  ];

  const taskDefinition = new aws.ecs.TaskDefinition(name('server-task'), {
    family: name('server'),
    requiresCompatibilities: ['EC2'],
    networkMode: 'bridge',
    executionRoleArn: executionRole.arn,
    taskRoleArn: taskRole.arn,
    containerDefinitions: pulumi.jsonStringify([
      {
        name: CONTAINER_NAME,
        image: args.imageRef,
        essential: true,
        // t3.micro has ~900 MiB for tasks; reserve 256 MiB, cap at 768 MiB.
        memoryReservation: 256,
        memory: 768,
        portMappings: [{ containerPort: SERVER_PORT, hostPort: SERVER_PORT, protocol: 'tcp' }],
        environment,
        secrets: youtubeKeyParam ? [{ name: 'YOUTUBE_API_KEY', valueFrom: youtubeKeyParam.arn }] : [],
        healthCheck: {
          command: ['CMD-SHELL', `wget -qO- http://127.0.0.1:${SERVER_PORT}/health >/dev/null || exit 1`],
          interval: 30,
          timeout: 5,
          retries: 3,
          startPeriod: 20,
        },
        stopTimeout: 10,
        logConfiguration: {
          logDriver: 'awslogs',
          options: {
            'awslogs-group': logGroup.name,
            'awslogs-region': args.region,
            'awslogs-stream-prefix': 'server',
          },
        },
      },
    ]),
  });

  const service = new aws.ecs.Service(
    name('server-service'),
    {
      name: 'server',
      cluster: cluster.arn,
      taskDefinition: taskDefinition.arn,
      launchType: 'EC2',
      desiredCount: 1,
      // One instance + fixed host port 4000: stop the old task before starting the new one.
      deploymentMinimumHealthyPercent: 0,
      deploymentMaximumPercent: 100,
      deploymentCircuitBreaker: { enable: true, rollback: true },
      enableExecuteCommand: true,
      // `pulumi up` waits until the new task is running (or the deploy rolls back).
      waitForSteadyState: true,
    },
    // Create after (and destroy before) the instance the task runs on.
    { dependsOn: [instance] },
  );

  return { cluster, service, instance, logGroup };
}
