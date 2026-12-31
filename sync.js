// Saves each signed-in user's shelf to Firestore. Load this AFTER auth.js.
import { getApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js";

const app = getApp();               // the app that auth.js already set up
const auth = getAuth(app);
const db = getFirestore(app);

const OWNER = 'hs-owner';           // whose shelf this browser is holding
const DIRTY = 'hs-dirty';           // changes not yet saved online
let user = null, ready = false, offline = false, timer, lastSaved = '';

// book descriptions are left out to keep the file small; the app fetches them again
const pack = () => JSON.stringify(S, (key, value) => (key === 'description' || key === 'view' ? undefined : value));

async function upload() {
  if (!user || !ready) return;
  const data = pack();
  try {
    await setDoc(doc(db, 'users', user.uid), { data, updatedAt: Date.now() });
    lastSaved = data;
    if (pack() === data) localStorage.removeItem(DIRTY);
  } catch (e) {
    console.error(e);
    toast('Could not save your shelf online.');
  }
}

// every time the app saves in the browser, also save online
const saveHere = window.save;
window.save = function () {
  saveHere();
  if ((!ready && !offline) || pack() === lastSaved) return;
  localStorage.setItem(DIRTY, '1');
  clearTimeout(timer);
  timer = setTimeout(upload, 800);
};

function use(shelf) {
  const view = S.view;
  S = Object.assign(fresh(false), shelf, { view });
  saveHere();
  refresh();
}

onAuthStateChanged(auth, async current => {
  clearTimeout(timer);
  const owner = localStorage.getItem(OWNER);
  user = current;
  ready = offline = false;

  if (!user) {                      // signed out: don't leave the shelf for the next person
    if (owner && !localStorage.getItem(DIRTY)) {
      localStorage.removeItem(OWNER);
      use({});
    }
    return;
  }

  try {
    const snap = await getDoc(doc(db, 'users', user.uid));
    if (auth.currentUser?.uid !== current.uid) return;
    const unsaved = owner === current.uid && localStorage.getItem(DIRTY);

    if (snap.exists() && !unsaved) {
      const cloud = JSON.parse(snap.data().data);
      if (!owner) {                 // books added before signing in are kept too
        const have = new Set(cloud.books.map(b => b.title.toLowerCase()));
        cloud.books.push(...S.books.filter(b => !have.has(b.title.toLowerCase())));
        cloud.log.push(...S.log);
      }
      use(cloud);
      lastSaved = snap.data().data;
    } else if (owner && owner !== current.uid) {
      use({});                      // a new account on someone else's browser starts empty
    }
    localStorage.setItem(OWNER, current.uid);
    ready = true;
    if (pack() !== lastSaved) await upload();
    toast('Your shelf is saved to your account.');
  } catch (e) {
    console.error(e);
    offline = owner === current.uid;
    toast('Could not load your online shelf. Check your internet and the Firestore rules.');
  }
});
