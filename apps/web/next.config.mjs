/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@fincore/config', '@fincore/shared-types', '@fincore/validation'],
  output: 'standalone',
};

export default nextConfig;
