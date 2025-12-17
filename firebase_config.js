// ここにFirebaseのコンソールからコピーした設定を貼り付けてください
// const firebaseConfig = { ... }; の部分です

const firebaseConfig = {
    apiKey: "AIzaSyB5waWFio6IpGrOUPb389r-MezeLE2hP9s",
    authDomain: "shiftmanagement-2ab85.firebaseapp.com",
    projectId: "shiftmanagement-2ab85",
    storageBucket: "shiftmanagement-2ab85.firebasestorage.app",
    messagingSenderId: "636572289258",
    appId: "1:636572289258:web:263917450c18cd5bc1af93"
};

// Initialize Firebase
firebase.initializeApp(firebaseConfig);
const db = firebase.firestore();
