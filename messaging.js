/* Find readers, view profiles, and message them live.
   Load this AFTER profile.js. */
import { getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc, collection, addDoc, query, orderBy, onSnapshot }
  from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);

const me = () => auth.currentUser;
// one chat per pair of people, always named the same way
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
let unsubscribe = null;
// stop listening when the window closes
dlg.addEventListener('close', () => { unsubscribe?.(); unsubscribe = null; });

async function openChat(uid, other) {
  unsubscribe?.();
  const myId = me().uid;
  const id = chatIdFor(myId, uid);
  const chatRef = doc(db, 'chats', id);
  try {
    const chat = await getDoc(chatRef);
    if (!chat.exists()) await setDoc(chatRef, { participants: [myId, uid], createdAt: Date.now() });
  } catch (e) {
    toast('Could not open the chat. Check the rules are published.');
    return;
  }

  modal(`Chat with ${other.displayName}`, `
    <div id="msgs" style="height:300px;overflow:auto;display:flex;flex-direction:column;gap:6px;padding:6px 2px"></div>
    <form id="sendForm" class="row" style="margin-top:10px">
      <input id="msgText" maxlength="500" placeholder="Write a message" autocomplete="off" style="flex:1">
      <button class="primary">Send</button>
    </form>
    <div class="sample" id="chatMsg"></div>`);

  const messages = query(collection(db, 'chats', id, 'messages'), orderBy('createdAt'));
  unsubscribe = onSnapshot(messages, snap => {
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
  });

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
      $('#chatMsg').textContent = 'Message not sent. Check your internet.';
    }
  };
  $('#msgText').focus();
}
