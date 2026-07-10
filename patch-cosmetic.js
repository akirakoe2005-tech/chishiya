const fs = require('fs');

const jsPath = 'outputs/multiplayer.js';
let js = fs.readFileSync(jsPath, 'utf8');

function replaceOnce(from, to) {
  if (!js.includes(from)) {
    throw new Error('Missing JS pattern: ' + from.slice(0, 120));
  }
  js = js.replace(from, to);
}

replaceOnce(
  "equippedNameplate:data.equippedNameplate!=null?data.equippedNameplate:(old.equippedNameplate||'')};localStorage.bbAccountBackup",
  "equippedNameplate:data.equippedNameplate!=null?data.equippedNameplate:(old.equippedNameplate||''),equippedCosmetic:data.equippedCosmetic!=null?data.equippedCosmetic:(old.equippedCosmetic||'')};localStorage.bbAccountBackup"
);

replaceOnce(
  "old.equippedNameplate=old.equippedNameplate||'';localStorage.bbAccountBackup",
  "old.equippedNameplate=old.equippedNameplate||'';old.equippedCosmetic=old.equippedCosmetic||'';localStorage.bbAccountBackup"
);

replaceOnce(
  "const nameplateMeta={'nameplate-cinnamoroll'",
  "const cosmeticMeta={'cosmetic-neon-led':{video:'videos/neon-led-cosmetic.mp4'}};const nameplateMeta={'nameplate-cinnamoroll'"
);

replaceOnce(
  "function renderShop(data){saveAccountBackupFromData(data);const equippedNameplate=data.equippedNameplate||'';if($('#shopCoins'))$('#shopCoins').textContent='Your coins: '+(data.coins||0)+' | Equipped emotes: '+((data.equippedEmotes||[]).length)+'/5 | Nameplate: '+(equippedNameplate?'equipped':'none');const owned=new Set(data.owned||[]);const equippedEmotes=new Set(data.equippedEmotes||[]);const items=data.items||[];$('#shopItems').innerHTML=items.length?items.map(item=>{const isOwned=owned.has(item.id);let isEquipped=false;let controls='';if(!isOwned){controls='<button data-buy=\"'+item.id+'\">Buy</button>'}else if(item.type==='emote'){isEquipped=equippedEmotes.has(item.id);controls=isEquipped?'<button data-unequip=\"'+item.id+'\">Unequip</button>':'<button data-equip=\"'+item.id+'\">Equip</button>'}else if(item.type==='nameplate'){isEquipped=equippedNameplate===item.id;controls=isEquipped?'<button data-clearnameplate=\"'+item.id+'\">Unequip</button>':'<button data-equipnameplate=\"'+item.id+'\">Equip</button>'}return '<article class=\"shopItem '+(item.type==='nameplate'?'shopNameplate':'')+'\">'+(item.image?'<img class=\"shopImg\" src=\"'+item.image+'\">':'')+'<b>'+item.name+'</b><small>'+item.type+(isEquipped?' | Equipped':'')+'</small><p>'+item.description+'</p><strong>'+item.price+' coins</strong>'+controls+'</article>'}).join(''):'<p class=\"notice\">Shop is ready. Add items to sell later.</p>';document.querySelectorAll('[data-buy]').forEach(btn=>btn.onclick=()=>buyShopItem(btn.dataset.buy));document.querySelectorAll('[data-equip]').forEach(btn=>btn.onclick=()=>equipEmote(btn.dataset.equip));document.querySelectorAll('[data-unequip]').forEach(btn=>btn.onclick=()=>unequipEmote(btn.dataset.unequip));document.querySelectorAll('[data-equipnameplate]').forEach(btn=>btn.onclick=()=>equipNameplate(btn.dataset.equipnameplate));document.querySelectorAll('[data-clearnameplate]').forEach(btn=>btn.onclick=()=>unequipNameplate())}",
  "function renderShop(data){saveAccountBackupFromData(data);const equippedNameplate=data.equippedNameplate||'';const equippedCosmetic=data.equippedCosmetic||'';if($('#shopCoins'))$('#shopCoins').textContent='Your coins: '+(data.coins||0)+' | Equipped emotes: '+((data.equippedEmotes||[]).length)+'/5 | Nameplate: '+(equippedNameplate?'equipped':'none')+' | Cosmetic: '+(equippedCosmetic?'equipped':'none');const owned=new Set(data.owned||[]);const equippedEmotes=new Set(data.equippedEmotes||[]);const items=data.items||[];$('#shopItems').innerHTML=items.length?items.map(item=>{const isOwned=owned.has(item.id);let isEquipped=false;let controls='';if(!isOwned){controls='<button data-buy=\"'+item.id+'\">Buy</button>'}else if(item.type==='emote'){isEquipped=equippedEmotes.has(item.id);controls=isEquipped?'<button data-unequip=\"'+item.id+'\">Unequip</button>':'<button data-equip=\"'+item.id+'\">Equip</button>'}else if(item.type==='nameplate'){isEquipped=equippedNameplate===item.id;controls=isEquipped?'<button data-clearnameplate=\"'+item.id+'\">Unequip</button>':'<button data-equipnameplate=\"'+item.id+'\">Equip</button>'}else if(item.type==='cosmetic'){isEquipped=equippedCosmetic===item.id;controls=isEquipped?'<button data-clearcosmetic=\"'+item.id+'\">Unequip</button>':'<button data-equipcosmetic=\"'+item.id+'\">Equip</button>'}const media=item.type==='cosmetic'?'<video class=\"shopImg shopVideo\" src=\"'+item.image+'\" autoplay muted loop playsinline></video>':(item.image?'<img class=\"shopImg\" src=\"'+item.image+'\">':'');return '<article class=\"shopItem '+(item.type==='nameplate'?'shopNameplate':'')+(item.type==='cosmetic'?' shopCosmetic':'')+'\">'+media+'<b>'+item.name+'</b><small>'+item.type+(isEquipped?' | Equipped':'')+'</small><p>'+item.description+'</p><strong>'+item.price+' coins</strong>'+controls+'</article>'}).join(''):'<p class=\"notice\">Shop is ready. Add items to sell later.</p>';document.querySelectorAll('[data-buy]').forEach(btn=>btn.onclick=()=>buyShopItem(btn.dataset.buy));document.querySelectorAll('[data-equip]').forEach(btn=>btn.onclick=()=>equipEmote(btn.dataset.equip));document.querySelectorAll('[data-unequip]').forEach(btn=>btn.onclick=()=>unequipEmote(btn.dataset.unequip));document.querySelectorAll('[data-equipnameplate]').forEach(btn=>btn.onclick=()=>equipNameplate(btn.dataset.equipnameplate));document.querySelectorAll('[data-clearnameplate]').forEach(btn=>btn.onclick=()=>unequipNameplate());document.querySelectorAll('[data-equipcosmetic]').forEach(btn=>btn.onclick=()=>equipCosmetic(btn.dataset.equipcosmetic));document.querySelectorAll('[data-clearcosmetic]').forEach(btn=>btn.onclick=()=>unequipCosmetic())}"
);

replaceOnce(
  "async function unequipNameplate(){try{const data=await api('unequip-nameplate',{accountToken});renderShop(data);if(state&&state.me){state.me.nameplate='';const p=state.players.find(x=>x.id===session.playerId);if(p)p.nameplate='';render()}}catch(e){alert(e.message)}}",
  "async function unequipNameplate(){try{const data=await api('unequip-nameplate',{accountToken});renderShop(data);if(state&&state.me){state.me.nameplate='';const p=state.players.find(x=>x.id===session.playerId);if(p)p.nameplate='';render()}}catch(e){alert(e.message)}}async function equipCosmetic(itemId){try{const data=await api('equip-cosmetic',{accountToken,itemId});renderShop(data);if(state&&state.me){state.me.cosmetic=data.equippedCosmetic||'';const p=state.players.find(x=>x.id===session.playerId);if(p)p.cosmetic=state.me.cosmetic;render()}}catch(e){alert(e.message)}}async function unequipCosmetic(){try{const data=await api('unequip-cosmetic',{accountToken});renderShop(data);if(state&&state.me){state.me.cosmetic='';const p=state.players.find(x=>x.id===session.playerId);if(p)p.cosmetic='';render()}}catch(e){alert(e.message)}}"
);

replaceOnce(
  "function playerNameHTML(p){const raw=(p&&p.name)||'';",
  "function cosmeticHTML(p){const meta=cosmeticMeta[p&&p.cosmetic];return meta?'<video class=\"playerCosmetic\" src=\"'+meta.video+'\" autoplay muted loop playsinline preload=\"auto\"></video><div class=\"playerCosmeticGlow\"></div>':''}function playerNameHTML(p){const raw=(p&&p.name)||'';"
);

replaceOnce(
  "$('#players').innerHTML=visualPlayers.map(p=>'<section class=\"zone '+(p.isTurn?'active ':'')+(p.freezeSkip?'frozenZone':'')+'\"><div class=\"row\"><h2>'",
  "$('#players').innerHTML=visualPlayers.map(p=>'<section class=\"zone '+(p.isTurn?'active ':'')+(p.freezeSkip?'frozenZone ':'')+(p.cosmetic?'cosmeticZone':'')+'\">'+cosmeticHTML(p)+'<div class=\"row\"><h2>'"
);

fs.writeFileSync(jsPath, js);
