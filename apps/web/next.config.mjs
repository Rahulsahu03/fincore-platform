/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@fincore/config', '@fincore/shared-types', '@fincore/validation'],
  ...(process.env.NEXT_STANDALONE === 'true' ? { output: 'standalone' } : {}),
};

export default nextConfig;
