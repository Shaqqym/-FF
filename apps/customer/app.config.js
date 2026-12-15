// app.json'a ek: Android push bildirimleri için Firebase (FCM) dosyası.
// google-services.json bu klasörde varsa ya da EAS'ta GOOGLE_SERVICES_JSON
// (dosya türünde ortam değişkeni) tanımlıysa uygulamaya eklenir. Yoksa uygulama
// yine derlenir ama Android'de bildirim gelmez.
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => {
  const local = path.join(__dirname, 'google-services.json');
  const googleServicesFile =
    process.env.GOOGLE_SERVICES_JSON || (fs.existsSync(local) ? './google-services.json' : undefined);
  if (!googleServicesFile) return config;
  return { ...config, android: { ...config.android, googleServicesFile } };
};
