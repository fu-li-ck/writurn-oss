const hostname = process.env.RENDER_EXTERNAL_HOSTNAME;
const port = Number(process.env.PORT || '10000');

if (!/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.onrender\.com$/.test(hostname ?? '')
    || !Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('Render did not provide a valid public hostname and port.');
}

Object.assign(process.env, {
  WRITURN_INTERVIEW: '1',
  WRITURN_INTERVIEW_PUBLIC_FILE: '',
  LIUCANG_HOST: '0.0.0.0',
  LIUCANG_PORT: String(port),
  LIUCANG_ALLOWED_HOSTS: [hostname, '127.0.0.1', 'localhost'].join(','),
  LIUCANG_SECURE_COOKIE: '1',
});

const { server } = await import('../../src/server.mjs');
server.listen(port, '0.0.0.0', () => console.log(`回写体验服务监听 ${port}`));
