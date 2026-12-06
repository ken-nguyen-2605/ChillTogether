import * as aws from '@pulumi/aws';
import * as pulumi from '@pulumi/pulumi';
import { createCdn } from './src/cdn';
import { createMainTable } from './src/dynamodb';
import { createServerImage } from './src/registry';
import { SERVER_PORT, createServerEcs } from './src/server-ecs';

// Single environment (class demo): one stack, `prod`, and unprefixed resource names.
const config = new pulumi.Config();
const region = aws.config.region ?? 'ap-southeast-1';

const table = createMainTable({
  onDemand: config.getBoolean('dynamoOnDemand') ?? false,
});

const { repository, imageRef } = createServerImage();

const { cluster, service, instance, logGroup } = createServerEcs({
  region,
  availabilityZone: config.get('availabilityZone') ?? `${region}a`,
  instanceType: config.get('instanceType') ?? 't3.micro',
  table,
  imageRef,
  youtubeApiKey: config.getSecret('youtubeApiKey'),
  extraEnv: {
    YOUTUBE_REGION_CODE: config.get('youtubeRegionCode') ?? '',
    MUSIC_PROVIDER: config.get('musicProvider') ?? 'audius',
  },
  sshKeyName: config.get('sshKeyName'),
  sshAllowedCidr: config.get('sshAllowedCidr'),
});

const cdn = createCdn({
  // The instance is not replaced on deploys, so its public DNS is a stable origin.
  originDomainName: instance.publicDns,
  originPort: SERVER_PORT,
});

export const apiUrl = pulumi.interpolate`https://${cdn.domainName}`;
export const healthUrl = pulumi.interpolate`https://${cdn.domainName}/health`;
export const cloudfrontDistributionId = cdn.id;
export const tableName = table.name;
export const ecrRepositoryUrl = repository.repositoryUrl;
export const serverImage = imageRef;
export const ecsCluster = cluster.name;
export const ecsService = service.name;
export const logGroupName = logGroup.name;
export const instanceId = instance.id;
export const instancePublicDns = instance.publicDns;
export const logsCommand = pulumi.interpolate`aws logs tail ${logGroup.name} --follow --region ${region}`;
export const containerShellCommand = pulumi.interpolate`aws ecs execute-command --region ${region} --cluster ${cluster.name} --task <task-id> --container chilltogether-server --interactive --command sh`;
export const instanceShellCommand = pulumi.interpolate`aws ssm start-session --region ${region} --target ${instance.id}`;
