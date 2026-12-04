import type { NextConfig } from 'next';
const nextConfig: NextConfig = {
  output: 'standalone',
  experimental: { agentUpgrade: 'security' },
  async headers() {
    return [
      { source: '/', headers: [{ key: 'Cache-Control', value: 'no-store' }] },
      { source: '/sw.js', headers: [{ key: 'Cache-Control', value: 'no-cache, no-store, must-revalidate' }] },
    ];
  },
  async rewrites() {
    return [{ source: '/api/:path*', destination: 'http://api:3001/api/:path*' }];
  },
};
export default nextConfig;
