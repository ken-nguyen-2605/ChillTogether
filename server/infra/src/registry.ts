import * as path from 'node:path';
import * as aws from '@pulumi/aws';
import * as dockerBuild from '@pulumi/docker-build';
import * as pulumi from '@pulumi/pulumi';

export interface ServerImage {
  repository: aws.ecr.Repository;
  /** Digest-pinned reference, e.g. `<account>.dkr.ecr.<region>.amazonaws.com/chilltogether-server@sha256:...`. */
  imageRef: pulumi.Output<string>;
}

/**
 * ECR repository + server image built locally from `server/Dockerfile` and pushed on `pulumi up`.
 * The image is rebuilt only when the build context changes, so the digest stays stable otherwise.
 */
export function createServerImage(): ServerImage {
  // Hyphenated so it doesn't clash with the manually created `chilltogether/server` repository.
  const repository = new aws.ecr.Repository('chilltogether-server-repo', {
    name: 'chilltogether-server',
    imageTagMutability: 'MUTABLE',
    // Let `pulumi destroy` delete the repository even when it still holds images.
    forceDelete: true,
  });

  new aws.ecr.LifecyclePolicy('chilltogether-server-repo-lifecycle', {
    repository: repository.name,
    policy: JSON.stringify({
      rules: [
        {
          rulePriority: 1,
          description: 'Keep only the 5 most recent images',
          selection: { tagStatus: 'any', countType: 'imageCountMoreThan', countNumber: 5 },
          action: { type: 'expire' },
        },
      ],
    }),
  });

  const auth = aws.ecr.getAuthorizationTokenOutput({ registryId: repository.registryId });
  const serverDir = path.resolve(__dirname, '..', '..');

  const image = new dockerBuild.Image('chilltogether-server-image', {
    context: { location: serverDir },
    dockerfile: { location: path.join(serverDir, 'Dockerfile') },
    // t3.micro is x86_64.
    platforms: [dockerBuild.Platform.Linux_amd64],
    tags: [pulumi.interpolate`${repository.repositoryUrl}:latest`],
    push: true,
    registries: [
      {
        address: repository.repositoryUrl,
        username: auth.userName,
        password: auth.password,
      },
    ],
  });

  return {
    repository,
    imageRef: pulumi.interpolate`${repository.repositoryUrl}@${image.digest}`,
  };
}
