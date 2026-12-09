import {spawn, spawnSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {createServer, connect} from 'node:net';
import {once} from 'node:events';
import {createInterface} from 'node:readline';
import {setTimeout as wait} from 'node:timers/promises';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../../', import.meta.url));
const runtime = join(root, 'build/interview-full');
const addressFile = join(runtime, 'public-url.txt');
const knownHosts = join(runtime, 'known_hosts');
const localhostRunKey = 'localhost.run ssh-ed25519 AAAAC3NzaC1lZDI1NTE5AAAAILVqOuSMnyeGDVO1lG6EaG5In/dXABCchhmHKkuRU2s9\n';
const cpolar = join(runtime,'cpolar','cpolar.exe');
const cpolarConfig = join(root,'data','interview','cpolar.yml');
const subdomainFile = join(root,'data','interview','cpolar-subdomain.txt');
const subdomain = existsSync(subdomainFile) ? readFileSync(subdomainFile,'utf8').trim().toLowerCase() : '';
const useCpolar = existsSync(cpolarConfig) && existsSync(cpolar);
const cpolarEnvironment = Object.fromEntries(Object.entries(process.env).filter(([key])=>!/^(?:HTTP|HTTPS|ALL|NO)_PROXY$/i.test(key)));
const servicePort = 4197, controlPort = 4198;
if (process.argv.includes('--stop')) {
  const socket = connect(controlPort, '127.0.0.1', () => socket.end('stop'));
  socket.on('error', () => console.log('面试服务已停止。'));
  await new Promise(resolve => socket.once('close', resolve));
  process.exit(0);
}
if (subdomain && (!useCpolar || !/^[a-z][a-z0-9-]{1,61}[a-z0-9]$/.test(subdomain))) {
  console.error('请先配置 cpolar 账号，再填写已保留的二级子域名称。');
  process.exit(1);
}
mkdirSync(runtime,{recursive:true});
let app, tunnel;
const lock = createServer(socket => {
  socket.setTimeout(2_000, () => socket.destroy());
  socket.once('data', data => {
    if (data.toString() !== 'stop') return socket.end();
    socket.end(() => process.exit(0));
  });
});
lock.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? '面试服务已经启动。' : error.message);
  if (error.code === 'EADDRINUSE' && existsSync(addressFile)) console.log(readFileSync(addressFile,'utf8').trim());
  process.exit(1);
});
lock.listen(controlPort,'127.0.0.1');
await once(lock,'listening');
process.on('exit', () => { tunnel?.kill(); app?.kill(); writeFileSync(addressFile,''); });
for (const signal of ['SIGINT','SIGTERM','SIGBREAK']) process.on(signal, () => process.exit(0));
if (!existsSync(knownHosts)) writeFileSync(knownHosts,localhostRunKey);
writeFileSync(addressFile,'');
const windowsSsh = [join(process.env.SystemRoot || 'C:/Windows','System32/OpenSSH/ssh.exe'),'D:/ProgramData/Git/usr/bin/ssh.exe'];
const ssh = process.platform === 'win32' ? (windowsSsh.find(path => existsSync(path)) || 'ssh') : 'ssh';
const nullFile = process.platform === 'win32' && !ssh.includes('Git') ? 'NUL' : '/dev/null';
const hostFile = knownHosts.replaceAll('\\','/');
app = spawn(process.execPath,['src/server.mjs'],{cwd:root,windowsHide:true,env:{...process.env,
  WRITURN_INTERVIEW:'1', WRITURN_INTERVIEW_PUBLIC_FILE:addressFile, LIUCANG_SECURE_COOKIE:'1',
  LIUCANG_HOST:'127.0.0.1', LIUCANG_PORT:String(servicePort), LIUCANG_ALLOWED_HOSTS:'127.0.0.1,localhost'
},stdio:['ignore','pipe','inherit']});
app.on('exit', () => process.exit(1));
app.on('error', error => { console.error(error.message); process.exit(1); });
await once(app.stdout,'data');
console.log('本机宣传页与体验空间已启动。正在获取公网链接。');

if (!useCpolar && spawnSync(ssh,['-V'],{windowsHide:true}).error) {
  console.error('未找到 Windows OpenSSH 客户端。');
  process.exit(1);
}
while (true) {
  const sshArgs = ['-F',nullFile,'-T','-o','StrictHostKeyChecking=yes','-o','HostKeyAlgorithms=ssh-ed25519','-o',`UserKnownHostsFile="${hostFile}"`,
    '-o','BatchMode=yes','-o','IdentityAgent=none','-o','IdentitiesOnly=yes','-o','IdentityFile=none',
    '-o','ConnectTimeout=15','-o','ExitOnForwardFailure=yes','-o','ServerAliveInterval=30',
    '-R',`80:127.0.0.1:${servicePort}`,'nokey@localhost.run'];
  const cpolarArgs = ['http','-config',cpolarConfig,'-region','cn_top','-proto','https','-inspect-addr','127.0.0.1:4199',
    '-log','stdout','-log-level','INFO','-tunnelName','writurn',...(subdomain ? ['-subdomain',subdomain] : []),`127.0.0.1:${servicePort}`];
  tunnel = spawn(useCpolar ? cpolar : ssh, useCpolar ? cpolarArgs : sshArgs,
    {windowsHide:true,stdio:['ignore','pipe','pipe'],env:useCpolar?cpolarEnvironment:process.env});
  for (const stream of [tunnel.stdout,tunnel.stderr]) {
    const lines = createInterface({input:stream});
    lines.on('line', line => {
      const pattern = useCpolar ? /https:\/\/[a-z0-9.-]+\.cpolar\.(?:cn|top|io)\b/i : /(?<=tunneled with tls termination, )https:\/\/[a-z0-9]+\.app\.lhr\.life\b/;
      const origin = line.match(pattern)?.[0];
      if (origin && (!subdomain || new URL(origin).hostname.split('.')[0] === subdomain)) {
        writeFileSync(addressFile,origin+'\n');
        console.log('分享链接 '+origin+'/');
      } else if (/failed|denied|timed out|known.host|level=(?:warning|error)/i.test(line) && !/token|credential/i.test(line)) console.error(line);
    });
  }
  await once(tunnel,'close');
  writeFileSync(addressFile,'');
  console.log('链接已断开，正在重新申请。');
  await wait(3_000);
}
