// import ngrok from 'ngrok';
// import dotenv from 'dotenv';

// dotenv.config();

// const connectNgrok = async () => {
//     try {
//         const url = await ngrok.connect({
//             addr: process.env.PORT || 5000,
//             authtoken: process.env.NGROK_AUTH_TOKEN
//         });
//         console.log('Ngrok URL:', url);
//         return url;
//     } catch (err) {
//         console.error('Error connecting to ngrok:', err);
//         return null;
//     }
// };


// connectNgrok();