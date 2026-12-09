import { roomFixtures, fixturePosition } from './room-placement.js';
export function roomPalette(dark) {
  return dark ? { wall:'#30433e',floor:'#293630',wood:'#987754',ink:'#ece3cf',line:'#5d6452',paper:'#e8ddc2',light:'#f6ca7b' } :
    { wall:'#c8c7bb',floor:'#c6ac88',wood:'#967252',ink:'#514537',line:'#c5b69e',paper:'#fff9ec',light:'#ffe6a2' };
}
export function roomDefinitions(c,dark) {
  return `<defs>
    <radialGradient id="room-wall-light" cx=".18" cy=".25" r=".9"><stop stop-color="${dark?'#567268':'#fffdf3'}" stop-opacity=".48"/><stop offset=".6" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#111812" stop-opacity=".25"/></radialGradient>
    <linearGradient id="room-brass"><stop stop-color="#574735"/><stop offset=".3" stop-color="#c6ae7c"/><stop offset=".48" stop-color="#f1dfac"/><stop offset=".65" stop-color="#b19460"/><stop offset="1" stop-color="#58462c"/></linearGradient>
    <linearGradient id="room-curtain"><stop stop-color="${dark?'#48544c':'#b9ad98'}"/><stop offset=".26" stop-color="${dark?'#8f9986':'#f2e9d6'}"/><stop offset=".52" stop-color="${dark?'#596757':'#c5bba6'}"/><stop offset=".78" stop-color="${dark?'#a0a78f':'#fff6df'}"/><stop offset="1" stop-color="${dark?'#45574b':'#b6aa92'}"/></linearGradient>
    <radialGradient id="room-upholstery" cx=".32" cy=".22" r=".88"><stop stop-color="${dark?'#a58c6d':'#b39a7d'}"/><stop offset=".55" stop-color="${dark?'#746049':'#8b7058'}"/><stop offset="1" stop-color="#40372e"/></radialGradient>
    <radialGradient id="room-cushion" cx=".37" cy=".33" r=".8"><stop stop-color="#c68d76"/><stop offset=".68" stop-color="#b07a64"/><stop offset=".94" stop-color="#915f4e"/><stop offset="1" stop-color="#ba8770"/></radialGradient>
    <linearGradient id="room-leaf" x2="1" y2=".4"><stop stop-color="#233c2e"/><stop offset=".48" stop-color="#72866a"/><stop offset=".5" stop-color="#4a6548"/><stop offset="1" stop-color="#2c4433"/></linearGradient>
    <linearGradient id="room-pot"><stop stop-color="#745944"/><stop offset=".35" stop-color="#bea487"/><stop offset=".62" stop-color="#aa8c6d"/><stop offset="1" stop-color="#614b39"/></linearGradient>
    <radialGradient id="room-vignette"><stop offset=".45" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1e211a" stop-opacity=".2"/></radialGradient>
    <filter id="room-contact" x="-60%" y="-100%" width="220%" height="300%"><feGaussianBlur stdDeviation="3"/></filter>
    <pattern id="room-wallpaper" width="19" height="6" patternUnits="userSpaceOnUse"><path d="M3 0v6m1.6-6v6" stroke="${dark?'#c4c4ad':'#746f62'}" stroke-width=".58" opacity=".27"/><path d="M0 1.2h19m-19 3h19" stroke="${c.paper}" stroke-width=".5" opacity=".14"/></pattern>
    <linearGradient id="room-spine"><stop stop-color="#fff" stop-opacity=".3"/><stop offset=".2" stop-color="#fff" stop-opacity=".03"/><stop offset=".7" stop-color="#000" stop-opacity=".03"/><stop offset="1" stop-color="#000" stop-opacity=".32"/></linearGradient>
    <pattern id="room-grain" width="79" height="13" patternUnits="userSpaceOnUse"><path d="M0 2Q20 0 43 3T79 2M0 8Q29 5 56 8T79 7M17 12h41" fill="none" stroke="#392519" stroke-width=".55" opacity=".18"/></pattern>
    <pattern id="room-weave" width="4" height="4" patternUnits="userSpaceOnUse"><path d="M0 1h4M1 0v4" stroke="#fff4df" stroke-width=".35" opacity=".07"/></pattern>
    <linearGradient id="room-shade"><stop stop-color="#a49172"/><stop offset=".35" stop-color="${dark?'#ffe6b0':'#f0e3c8'}"/><stop offset="1" stop-color="#bca47f"/></linearGradient>
    <linearGradient id="room-wall" x2=".7" y2="1"><stop stop-color="${dark?'#2c3835':'#dedcd0'}"/><stop offset="1" stop-color="${c.wall}"/></linearGradient>
    <linearGradient id="room-wood" x2="0" y2="1"><stop stop-color="${dark?'#ab8962':'#b28c64'}"/><stop offset=".48" stop-color="${c.wood}"/><stop offset="1" stop-color="${dark?'#71543d':'#79563c'}"/></linearGradient>
    <linearGradient id="room-floor" x2="0" y2="1"><stop stop-color="${dark?'#394336':'#d6c09c'}"/><stop offset="1" stop-color="${c.floor}"/></linearGradient>
    <linearGradient id="room-light"><stop stop-color="#fff3c7" stop-opacity=".46"/><stop offset="1" stop-color="#fff3c7" stop-opacity="0"/></linearGradient>
    <radialGradient id="room-lamp"><stop stop-color="#f7d792" stop-opacity="${dark?'.4':'.1'}"/><stop offset="1" stop-color="#f7d792" stop-opacity="0"/></radialGradient>
    <linearGradient id="room-fabric" x2="1" y2="1"><stop stop-color="${dark?'#bd9065':'#b98068'}"/><stop offset="1" stop-color="${dark?'#876044':'#88513f'}"/></linearGradient>
    <linearGradient id="room-sky" x2="0" y2="1"><stop stop-color="${dark?'#142c36':'#c6d6cc'}"/><stop offset="1" stop-color="${dark?'#4b6765':'#e7e9d5'}"/></linearGradient>
    <pattern id="room-rug-lines" width="8" height="8" patternUnits="userSpaceOnUse"><path d="M0 1h8M0 5h8" stroke="${dark?'#a29b7d':'#e3d4b6'}" stroke-width=".7" opacity=".3"/></pattern>
    <filter id="room-shadow" x="-30%" y="-30%" width="160%" height="180%"><feDropShadow dx="3" dy="6" stdDeviation="5" flood-color="#241c13" flood-opacity=".17"/></filter>
    <filter id="room-soft"><feGaussianBlur stdDeviation="8"/></filter>
    <clipPath id="room-window"><path d="M78 225V134a88 88 0 0 1 176 0v91Z"/></clipPath>
  </defs>`;
}
export function roomBackdrop(c,dark) {
  const slats=Array.from({length:8},(_,i)=>`<path d="M${40+i*130} 510L${-160+i*175} 720"/>`).join('');
  const curtain=[40,49,58,67,260,269,278,287].map(x=>`<path d="M${x} 29C${x-3} 100 ${x+5} 172 ${x+2} 250"/>`).join('');
  const joints=Array.from({length:8},(_,i)=>{const y=[548,596,663][i%3],t=(y-510)/210,x=40+i*130+(-200+i*45)*t;return `<path d="M${x} ${y}h${130+45*t}"/>`;}).join('');
  return `<rect width="1024" height="720" fill="url(#room-wall)"/>
    <rect width="1024" height="511" fill="url(#room-wall-light)"/><rect width="1024" height="511" fill="url(#room-wallpaper)"/><path d="M0 4L96 24V487L0 527Z" fill="#342f28" opacity=".06"/><path d="M1024 4L937 24V487L1024 527Z" fill="#342f28" opacity=".09"/>
    <path d="M0 3H1024L937 24H96Z" fill="${dark?'#767366':'#e5ddcb'}"/>
    <path d="M114 3l76 21M315 3l38 21M512 3v21M709 3l-38 21M910 3l-76 21" stroke="${c.ink}" stroke-width=".65" opacity=".18"/>
    <path d="M0 2H1024" stroke="${c.wood}" stroke-width="4"/><path d="M0 308H1024M0 314H1024" stroke="${c.line}" opacity=".2"/>
    <rect y="511" width="1024" height="209" fill="url(#room-floor)"/><g fill="none" stroke="${dark?'#192923':'#a88c69'}" stroke-width=".7" opacity=".42">${slats}${joints}</g>
    <path d="M0 504H1024" stroke="${dark?'#1c2b27':'#bba88a'}" stroke-width="12"/><path d="M0 499H1024" stroke="${c.paper}" stroke-width="3" opacity=".4"/>
    <g data-room-fixture="door">
      <path d="M13 209L76 219V494L13 520Z" fill="url(#room-wood)" stroke="${c.wood}" stroke-width="1.8"/>
      <path d="M22 231L65 236V331L22 335ZM22 357L65 353V479L22 494Z" fill="none" stroke="${c.line}" stroke-width="2"/>
      <path d="M52 344l10-1" stroke="url(#room-brass)" stroke-width="4"/>
    </g><g transform="translate(640 0)"><path data-room-fixture="window-frame" d="M71 233V134a95 95 0 0 1 190 0v99Z" fill="${dark?'#9b8f73':'#b5a58b'}" filter="url(#room-shadow)"/>
    <g clip-path="url(#room-window)"><rect x="70" y="40" width="200" height="200" fill="url(#room-sky)"/>${dark?'<circle cx="215" cy="99" r="6" fill="#f4e0af"/>':'<ellipse cx="177" cy="95" rx="75" ry="30" fill="#fffdf2" opacity=".4" filter="url(#room-soft)"/>'}
    <path d="M60 190Q71 168 85 177Q99 144 119 166Q126 140 144 156Q160 142 177 173Q195 164 209 181Q226 149 242 166Q262 144 276 166V240H60" fill="${dark?'#315d57':'#99b4a4'}"/><path d="M60 215Q82 186 97 203Q118 178 137 201Q151 178 166 197Q185 172 202 193Q224 175 242 200Q264 181 276 203V240H60" fill="${dark?'#24483f':'#819e8b'}"/>
    <path d="M165 44V235M75 140H260" stroke="${dark?'#b8ad90':'#f0e8d9'}" stroke-width="6"/></g>
    <path d="M69 231H265l9 7H61Z" fill="${c.paper}"/><path d="M61 238H274v6H61Z" fill="${c.wood}" filter="url(#room-shadow)"/>
    <g data-room-fixture="curtain-track">${[39,164,289].map(x=>`<rect x="${x-5}" y="8" width="10" height="4" rx="1" fill="${c.wood}"/><path d="M${x} 11v7" stroke="${c.wood}" stroke-width="3"/>`).join('')}<rect x="29" y="17" width="270" height="7" rx="1.5" fill="url(#room-brass)"/><path d="M31 22h266" stroke="${c.wood}" stroke-width="1"/>${[29,299].map(x=>`<rect x="${x-2}" y="16" width="4" height="9" rx="1" fill="${c.wood}"/>`).join('')}${[40,48,56,64,72,261,268,275,282,289].map(x=>`<rect x="${x-1.5}" y="22" width="3" height="4" fill="${c.wood}"/><path d="M${x} 26v4" stroke="${c.wood}" stroke-width="1.3"/>`).join('')}</g>
    <g filter="url(#room-shadow)"><path d="M35 29H80L76 254Q56 250 32 255Z" fill="url(#room-curtain)"/><path d="M254 29H292L298 255Q279 249 255 254Z" fill="url(#room-curtain)"/><g fill="none" stroke="${c.paper}" stroke-width=".7" opacity=".35">${curtain}</g><path d="M34 247q23-4 43 0M256 247q22-4 40 1" fill="none" stroke="${c.wood}" opacity=".3"/></g>
    </g>${!dark?'<path transform="translate(1024) scale(-1 1)" d="M130 512L320 512L639 654L316 654Z" fill="url(#room-light)"/><path d="M220 512L229 512L481 654L467 654Z" fill="#786b54" opacity=".1"/>':''}
    <ellipse cx="517" cy="583" rx="211" ry="70" fill="#201b13" opacity=".09" filter="url(#room-soft)"/>
    <ellipse cx="513" cy="578" rx="203" ry="65" fill="${dark?'#6e7360':'#bb9974'}"/><ellipse cx="513" cy="578" rx="203" ry="65" fill="url(#room-rug-lines)"/>
    <ellipse cx="513" cy="578" rx="183" ry="52" stroke="${c.paper}" fill="none" opacity=".48"/><ellipse cx="513" cy="578" rx="175" ry="48" stroke="${c.paper}" fill="none" opacity=".25"/>
    `;
}
export function roomFurnishings(c,dark,scene={},selected='',exporting=false) {
  const frames={lamp:[295,306,78,230],sofa:[350,389,280,176],table:[602,475,130,80],plant:[818,150,46,88],pendant:[617,45,86,100]};
  function start(key){const p=fixturePosition(scene,key),d=roomFixtures[key],dx=(p.x-d.x)*95,dy=(p.z-d.z)*28-(p.y-d.y)*100;
    const [x,y,w,h]=frames[key];return `<g transform="translate(${dx} ${dy})" ${exporting?'':`data-room-furniture="fixture-${key}" role="button" tabindex="0" aria-label="调整${d.name}"`}>${selected==='fixture-'+key?`<rect x="${x-5}" y="${y-5}" width="${w+10}" height="${h+10}" fill="none" stroke="#d6a55b" stroke-dasharray="4 4"/>`:''}`;
  }
  return `${start('lamp')}<g data-room-fixture="floor-lamp" transform="translate(-250)">
    <ellipse cx="584" cy="532" rx="32" ry="8" fill="#15130f" opacity=".3" filter="url(#room-contact)"/>
    <ellipse cx="584" cy="528" rx="24" ry="6" fill="#423d32"/><ellipse cx="584" cy="526" rx="24" ry="5" fill="url(#room-brass)"/>
    <rect x="581.5" y="338" width="5" height="188" fill="url(#room-brass)"/><ellipse cx="584" cy="526" rx="5" ry="2" fill="#60503b"/>
    ${dark?'<ellipse cx="584" cy="367" rx="106" ry="114" fill="url(#room-lamp)"/>':''}
    <path d="M561 310h46l15 51h-76Z" fill="url(#room-shade)" filter="url(#room-shadow)"/>
    <ellipse cx="584" cy="310" rx="23" ry="3" fill="#a28d6c"/><ellipse cx="584" cy="361" rx="38" ry="4" fill="${dark?'#ffe6ae':'#ddcfb1'}"/>
    <path d="M547 359q37 6 74 0M562 312h44" fill="none" stroke="${c.paper}" opacity=".7"/><path d="M606 362v14" stroke="#8f754a" stroke-width=".8"/><circle cx="606" cy="377" r="1.5" fill="${c.wood}"/>
    </g></g>${start('sofa')}<ellipse cx="473" cy="545" rx="90" ry="18" fill="#231c15" opacity=".15" filter="url(#room-soft)"/>
    <g transform="translate(365 393) scale(1.5 .93)" filter="url(#room-shadow)"><path d="M19 120l-7 44M145 120l8 44" stroke="${dark?'#85684b':'#644a35'}" stroke-width="8"/>
    <path d="M10 105V36Q10 0 43 0H123Q153 0 153 37V112" fill="url(#room-upholstery)"/><path d="M28 94V38q0-20 21-20h68q20 0 20 22v54" stroke="${c.paper}" stroke-opacity=".22" fill="none"/>
    <path d="M10 105V36Q10 0 43 0H123Q153 0 153 37V112" fill="url(#room-weave)"/><rect x="4" y="80" width="155" height="49" rx="16" fill="url(#room-upholstery)"/><rect x="-4" y="58" width="28" height="71" rx="13" fill="url(#room-upholstery)"/><rect x="140" y="58" width="28" height="71" rx="13" fill="url(#room-upholstery)"/>
    <path d="M25 85q54-10 110 0" stroke="#e6cfad" opacity=".22" fill="none"/><path d="M29 111h105" stroke="#572f22" opacity=".35"/>
    <path d="M31 33q15 2 30 0 1 0 1 2-2 24 0 47 0 2-2 2H32q-2 0-2-2 2-23 0-47 0-2 1-2Z" fill="url(#room-cushion)" stroke="#926550" stroke-width=".6"/>
    <path d="M31 46q15-2 30 0M31 47.5q15-2 30 0M31 70q15 2 30 0M31 71.5q15 2 30 0" stroke="#dec7aa" stroke-width=".5" fill="none"/>
    <path d="M107 85q18 5 30 0l-7 53-39-3Z" fill="${dark?'#798575':'#748779'}"/><path d="M95 133l-2 9m8-8-2 9m8-8-2 9m8-8-2 9m8-8-2 9" stroke="${dark?'#798575':'#748779'}" stroke-width="2"/></g>
    </g>${start('table')}<g transform="translate(654 481) scale(1 .82)"><ellipse cx="27" cy="82" rx="36" ry="9" fill="#211b13" opacity=".13"/><path d="M10 29L4 81M45 29l9 52" stroke="${c.wood}" stroke-width="5"/><ellipse cx="28" cy="29" rx="47" ry="15" fill="url(#room-wood)"/><ellipse cx="28" cy="26" rx="47" ry="13" fill="${dark?'#b28f60':'#ba966e'}"/><ellipse cx="28" cy="26" rx="47" ry="13" fill="url(#room-grain)"/>
    <path d="M-3 22l32 4 11-13-31-3Z" fill="${c.paper}"/><path d="M0 19l31 4 10-13-30-3Z" fill="${dark?'#8b5143':'#a15e49'}"/>
    <ellipse cx="48" cy="22" rx="15" ry="4" fill="${c.paper}"/><rect x="39" y="2" width="18" height="19" rx="4" fill="${c.paper}"/><ellipse cx="48" cy="3" rx="7" ry="2" fill="#73533c"/><path d="M57 6q12 0 6 9h-6" fill="none" stroke="${c.paper}" stroke-width="3"/></g>
    </g>${start('plant')}<g transform="translate(834 164) scale(.45)"><ellipse cx="21" cy="156" rx="32" ry="8" fill="#1b251d" opacity=".12"/><path d="M20 105V10M20 72L-5 45M20 49L45 26M20 85L51 64" stroke="#66765b" stroke-width="3"/>
    ${[[-6,40,-32,1],[45,21,34,1],[18,6,0,1.1],[52,62,50,.85]].map(([x,y,angle,scale])=>`<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})"><path d="M0-29C-24-8-16 17 0 29C19 12 22-13 0-29Z" fill="url(#room-leaf)"/><path d="M0-25V27M0-8l-10-9M0 3l11-10M0 12l-9-7" fill="none" stroke="#a2ad88" stroke-width=".55" opacity=".5"/></g>`).join('')}
    <path d="M-4 99h50l-7 49H4Z" fill="url(#room-pot)"/><ellipse cx="21" cy="99" rx="25" ry="6" fill="#4b4030"/><path d="M5 107l4 32M15 108l2 31M26 108v31M37 106l-3 33" stroke="${c.paper}" opacity=".15"/></g></g>${start('pendant')}<path d="M660 46v51" stroke="${c.wood}" stroke-width="2"/><path d="M651 97h18l32 39h-82Z" fill="url(#room-brass)"/><ellipse cx="660" cy="136" rx="41" ry="6" fill="${dark?'#ffe1a1':'#d6c7a6'}"/></g>`;
}
