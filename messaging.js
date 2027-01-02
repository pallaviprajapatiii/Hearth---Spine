/* Find readers, message them live, and block or report them.
   Load this AFTER profile.js. It replaces the earlier messaging.js. */
import { getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, addDoc, query, orderBy, onSnapshot }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);

const me = () => auth.currentUser;
const chatIdFor = (a, b) => [a, b].sort().join('_');

const readersBtn = document.createElement('button');
readersBtn.textContent = 'Readers';
document.querySelector('header').append(readersBtn);
readersBtn.onclick = () => me() ? openFind() : toast('Sign in first');

/* ---------- find a reader ---------- */
function openFind() {
  modal('Find a reader', `
    <label>Type their exact username<input id="fUser" autocomplete="off"></label>
    <div class="row"><button class="primary" id="fGo">Find</button></div>
    <div id="fOut" style="margin-top:12px"></div>`);
  const go = () => findReader($('#fUser').value.trim().toLowerCase());
  $('#fGo').onclick = go;
  $('#fUser').onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#fUser').focus();
}

async function findReader(username) {
  const out = $('#fOut');
  if (!username) return;
  out.textContent = 'Searching…';
  try {
    const nameSnap = await getDoc(doc(db, 'usernames', username));
    if (!nameSnap.exists()) { out.textContent = 'No reader with that username.'; return; }
    const uid = nameSnap.data().uid;
    const snap = await getDoc(doc(db, 'profiles', uid));
    if (!snap.exists()) { out.textContent = 'That profile is not set up yet.'; return; }
    showProfile(uid, snap.data());
  } catch (e) {
    out.textContent = 'Could not search. Check your internet and try again.';
  }
}

function showProfile(uid, p) {
  const self = uid === me().uid;
  modal(p.displayName, `
    <div class="sample">@${esc(p.username)}</div>
    <p style="margin:12px 0">${esc(p.bio || 'No bio yet.')}</p>
    ${self ? '<div class="sample">This is your profile.</div>'
           : '<div class="row"><button class="primary" id="msgBtn">Message</button></div>'}`);
  $('#msgBtn')?.addEventListener('click', () => openChat(uid, p));
}

/* ---------- chat ---------- */
let stopChat = [];
function stopListening() { stopChat.forEach(f => f()); stopChat = []; }
dlg.addEventListener('close', stopListening);

// creates the chat the first time, then reuses it
async function ensureChat(uid) {
  const myId = me().uid;
  const id = chatIdFor(myId, uid);
  const ref = doc(db, 'chats', id);
  const chat = await getDoc(ref);
  if (!chat.exists()) await setDoc(ref, { participants: [myId, uid], createdAt: Date.now() });
  return { id, ref };
}

// blockedBy holds the uid of whoever blocked, or null
async function setBlock(ref, value) {
  try {
    await setDoc(ref, { blockedBy: value }, { merge: true });
    toast(value ? 'Reader blocked' : 'Reader unblocked');
  } catch (e) {
    toast('Could not change the block. Check the rules are published.');
  }
}

async function openChat(uid, other) {
  stopListening();
  const myId = me().uid;
  let id, ref;
  try {
    ({ id, ref } = await ensureChat(uid));
  } catch (e) {
    toast('Could not open the chat. Check the rules are published.');
    return;
  }

  modal(`Chat with ${other.displayName}`, `
    <div id="blockTool" class="row" style="margin:0 0 8px"></div>
    <div class="row" style="margin:0 0 8px"><button id="reportBtn">Report</button></div>
    <div id="reportBox" hidden style="margin-bottom:10px">
      <label>Why are you reporting?<select id="rWhy">
        <option>Spam</option><option>Harassment</option><option>Inappropriate content</option><option>Something else</option>
      </select></label>
      <div class="row"><button id="rSend">Send report</button></div>
    </div>
    <div id="msgs" style="height:280px;overflow:auto;display:flex;flex-direction:column;gap:6px;padding:6px 2px"></div>
    <form id="sendForm" class="row" style="margin-top:10px">
      <input id="msgText" maxlength="500" placeholder="Write a message" autocomplete="off" style="flex:1">
      <button class="primary">Send</button>
    </form>
    <div class="sample" id="chatMsg"></div>`);

  // block state: updates live
  stopChat.push(onSnapshot(ref, snap => {
    if (!$('#blockTool')) return;
    const blockedBy = snap.data()?.blockedBy || null;
    const iBlocked = blockedBy === myId;
    const theyBlocked = !!blockedBy && !iBlocked;
    $('#blockTool').innerHTML = theyBlocked ? ''
      : iBlocked ? '<button id="unblockBtn">Unblock</button>'
      : '<button id="blockBtn">Block</button>';
    $('#sendForm').hidden = !!blockedBy;
    $('#chatMsg').textContent = iBlocked ? 'You blocked this reader. Unblock to chat again.'
      : theyBlocked ? 'You can’t message this reader.' : '';
    $('#blockBtn')?.addEventListener('click', () => setBlock(ref, myId));
    $('#unblockBtn')?.addEventListener('click', () => setBlock(ref, null));
  }, () => {}));

  // reporting
  $('#reportBtn').onclick = () => { $('#reportBox').hidden = !$('#reportBox').hidden; };
  $('#rSend').onclick = async () => {
    try {
      await addDoc(collection(db, 'reports'), {
        reporter: myId, reported: uid, chatId: id, reason: $('#rWhy').value, createdAt: Date.now()
      });
      $('#reportBox').hidden = true;
      toast('Thanks. Your report has been saved.');
    } catch (e) {
      toast('Could not send the report. Check the rules are published.');
    }
  };

  // messages: live
  const messages = query(collection(db, 'chats', id, 'messages'), orderBy('createdAt'));
  stopChat.push(onSnapshot(messages, snap => {
    const box = $('#msgs');
    if (!box) return;
    box.innerHTML = snap.docs.map(d => {
      const m = d.data(), mine = m.sender === myId;
      return `<div style="align-self:${mine ? 'flex-end' : 'flex-start'};max-width:80%;padding:7px 11px;border-radius:12px;background:${mine ? '#8e4a32' : '#3d2314'};overflow-wrap:anywhere">${esc(m.text)}</div>`;
    }).join('') || '<div class="sample">No messages yet. Say hello.</div>';
    box.scrollTop = box.scrollHeight;
  }, () => {
    const note = $('#chatMsg');
    if (note) note.textContent = 'Could not load messages. Check the rules are published.';
  }));

  // sending
  $('#sendForm').onsubmit = async e => {
    e.preventDefault();
    const input = $('#msgText');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    try {
      await addDoc(collection(db, 'chats', id, 'messages'), { sender: myId, text, createdAt: Date.now() });
    } catch (err) {
      input.value = text;
      $('#chatMsg').textContent = 'Message not sent. Check your internet, or whether this reader has blocked you.';
    }
  };
  $('#msgText').focus();
}
