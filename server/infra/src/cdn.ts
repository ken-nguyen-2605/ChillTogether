import * as aws from '@pulumi/aws';
import * as pulumi from '@pulumi/pulumi';

export interface CdnInput {
  originDomainName: pulumi.Input<string>;
  originPort: number;
}

/**
 * CloudFront in front of the EC2 server: HTTPS for the mobile app, no caching,
 * and every viewer header/query string forwarded so the Socket.IO WebSocket upgrade
 * and the `X-Guest-Id` header reach the server.
 */
export function createCdn({ originDomainName, originPort }: CdnInput): aws.cloudfront.Distribution {
  const cachingDisabled = aws.cloudfront.getCachePolicyOutput({ name: 'Managed-CachingDisabled' });
  const allViewerExceptHost = aws.cloudfront.getOriginRequestPolicyOutput({
    name: 'Managed-AllViewerExceptHostHeader',
  });

  const originId = 'chilltogether-ec2';

  return new aws.cloudfront.Distribution('chilltogether-cdn', {
    enabled: true,
    isIpv6Enabled: true,
    comment: 'ChillTogether server',
    // Includes edge locations in Asia (Vietnam); PriceClass_100 is North America + Europe only.
    priceClass: 'PriceClass_200',
    origins: [
      {
        originId,
        domainName: originDomainName,
        customOriginConfig: {
          httpPort: originPort,
          httpsPort: 443,
          originProtocolPolicy: 'http-only',
          originSslProtocols: ['TLSv1.2'],
          originReadTimeout: 60,
          originKeepaliveTimeout: 5,
        },
      },
    ],
    defaultCacheBehavior: {
      targetOriginId: originId,
      viewerProtocolPolicy: 'redirect-to-https',
      allowedMethods: ['GET', 'HEAD', 'OPTIONS', 'PUT', 'POST', 'PATCH', 'DELETE'],
      cachedMethods: ['GET', 'HEAD'],
      cachePolicyId: cachingDisabled.apply((policy) => policy.id!),
      originRequestPolicyId: allViewerExceptHost.apply((policy) => policy.id!),
      compress: true,
    },
    restrictions: {
      geoRestriction: { restrictionType: 'none' },
    },
    viewerCertificate: {
      cloudfrontDefaultCertificate: true,
    },
  });
}
