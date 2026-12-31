import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js";
import { getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
         signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js";

const firebaseConfig = {
  apiKey: "AIzaSyCYBPtxZ4N6qQ2P051SOvW07f-ciOZtYOc",
  authDomain: "hearthandspine-30bd9.firebaseapp.com",
  projectId: "hearthandspine-30bd9",
  storageBucket: "hearthandspine-30bd9.firebasestorage.app",
  messagingSenderId: "181271252380",
  appId: "1:181271252380:web:eaf153c5610b49aec2cc59",
  measurementId: "G-9JJPXLRF53"
};


const auth = getAuth(initializeApp(firebaseConfig));

const button = document.createElement('button');
button.textContent = 'Sign in';
document.querySelector('header').append(button);

onAuthStateChanged(auth, user => {
  button.textContent = user ? 'Sign out' : 'Sign in';
});

button.onclick = async () => {
  if (auth.currentUser) {
    await signOut(auth);
    toast('Signed out');
    return;
  }
  modal('Your account', `
    <label>Email<input id="email" type="email"></label>
    <label>Password (at least 6 characters)<input id="pass" type="password"></label>
    <div class="row">
      <button class="primary" id="login">Sign in</button>
      <button id="signup">Create account</button>
    </div>`);

  const run = async (action, message) => {
    try {
      await action(auth, $('#email').value.trim(), $('#pass').value);
      dlg.close();
      toast(message);
    } catch (e) {
      toast('Could not continue: ' + e.code.replace('auth/', '').replaceAll('-', ' '));
    }
  };
  $('#login').onclick = () => run(signInWithEmailAndPassword, 'Welcome back');
  $('#signup').onclick = () => run(createUserWithEmailAndPassword, 'Account created');
};