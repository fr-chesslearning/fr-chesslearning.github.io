// Petit serveur local pour tester l'application (le site est 100 % statique :
// sur GitHub Pages, ce fichier n'est pas utilisé).
const path = require('path');
const os = require('os');
const express = require('express');

const PORT = process.env.PORT || 3000;
const app = express();
app.use(express.static(path.join(__dirname, 'public'), { extensions: ['html'] }));

app.listen(PORT, '0.0.0.0', () => {
  console.log(`♞ Échecs Académie : http://localhost:${PORT}`);
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal) console.log(`   Sur ton téléphone (même Wi-Fi) : http://${i.address}:${PORT}`);
    }
  }
});
