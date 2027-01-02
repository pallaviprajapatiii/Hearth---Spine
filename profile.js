/* Profile setup: a username, display name and bio, saved to Firebase.
   Load this AFTER auth.js. */
import { getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, getDoc, runTransaction } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = getApp();
const auth = getAuth(app);
const db = getFirestore(app);
let profile = null; // the signed-in user's saved profile, if any

function openSetup(existing) {
  modal(existing ? 'Edit your profile' : 'Set up your profile', `
    <label>Username (3–20 letters, numbers or _)<input id="pUser" value="${esc(existing?.username || '')}"></label>
    <label>Display name<input id="pName" maxlength="40" value="${esc(existing?.displayName || '')}"></label>
    <label>Bio<textarea id="pBio" rows="3" maxlength="200">${esc(existing?.bio || '')}</textarea></label>
    <div class="row"><button class="primary" id="pSave">Save profile</button></div>
    <div class="sample" id="pMsg"></div>`);
  $('#pSave').onclick = saveProfile;
}

async function saveProfile() {
  const user = auth.currentUser;
  const username = $('#pUser').value.trim().toLowerCase();
  const displayName = $('#pName').value.trim();
  const bio = $('#pBio').value.trim();
  const msg = $('#pMsg');

  if (!/^[a-z0-9_]{3,20}$/.test(username)) { msg.textContent = 'Username: 3–20 letters, numbers or underscores.'; return; }
  if (!displayName) { msg.textContent = 'Please enter a display name.'; return; }
  msg.textContent = 'Saving…';

  try {
    await runTransaction(db, async tx => {
      const nameRef = doc(db, 'usernames', username);
      const taken = await tx.get(nameRef);
      if (taken.exists() && taken.data().uid !== user.uid) throw new Error('taken');

      // the user changed their username: free up the old one
      const old = profile?.username;
      if (old && old !== username) tx.delete(doc(db, 'usernames', old));
      // reserve the new name only if it's not already theirs (the rules allow create, not update)
      if (!taken.exists()) tx.set(nameRef, { uid: user.uid });

      tx.set(doc(db, 'profiles', user.uid), { username, displayName, bio, updatedAt: Date.now() });
    });
    profile = { username, displayName, bio };
    dlg.close();
    toast('Profile saved');
  } catch (e) {
    msg.textContent = e.message === 'taken'
      ? 'That username is taken. Try another.'
      : 'Could not save. Check your internet and try again.';
  }
}

// a "My profile" button in the top bar
const myBtn = document.createElement('button');
myBtn.textContent = 'My profile';
document.querySelector('header').append(myBtn);
myBtn.onclick = () => auth.currentUser ? openSetup(profile) : toast('Sign in first');

// after signing in, show the setup box if this person has no profile yet
onAuthStateChanged(auth, async user => {
  profile = null;
  if (!user) return;
  try {
    const snap = await getDoc(doc(db, 'profiles', user.uid));
    if (snap.exists()) profile = snap.data();
    else openSetup(null);
  } catch (e) {
    toast('Could not load your profile. Check your internet.');
  }
});
