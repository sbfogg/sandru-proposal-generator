// Copy this file to public/firebase-config.js and fill in your own values.
// firebase-config.js is git-ignored so that a deployment's project
// identifiers stay out of the repository.
//
// These are the "web app" settings from the Firebase console
// (Project settings > General > Your apps). They are identifiers, not
// secrets: Firebase security comes from Auth and the server-side checks in
// functions/index.js, not from hiding this object.
export const firebaseConfig = {
  apiKey: "YOUR_FIREBASE_WEB_API_KEY",
  authDomain: "your-project-id.firebaseapp.com",
  projectId: "your-project-id",
  storageBucket: "your-project-id.firebasestorage.app",
  messagingSenderId: "000000000000",
  appId: "1:000000000000:web:0000000000000000000000",
};

// Google Workspace domain whose accounts may sign in. Must match
// ALLOWED_DOMAIN in functions/.env, which is the check that actually counts.
export const ALLOWED_DOMAIN = "example.com";
