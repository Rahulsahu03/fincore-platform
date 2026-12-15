/** @type {import('next').NextConfig} */
const apiProxyTarget = process.env.API_PROXY_TARGET || 'https://fincore-api-pfzp.onrender.com';

const nextConfig = {
  transpilePackages: ['@fincore/config', '@fincore/shared-types', '@fincore/validation'],
  ...(process.env.NEXT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
  async rewrites() {
    if (process.env.NODE_ENV === 'production' && !process.env.NEXT_PUBLIC_API_URL) {
      return [
        {
          source: '/api/:path*',
          destination: `${apiProxyTarget}/api/:path*`,
        },
      ];
    }
    return [];
  },
};

export default nextConfig;
