const fs = require("fs");
const path = require("path");

const ONU_FILE = path.join("./db", "onu_list.json");

// Membaca data yang sudah disimpan
function readOnuList() {
  if (!fs.existsSync(ONU_FILE)) return [];
  const content = fs.readFileSync(ONU_FILE, "utf-8");
  try {
    return JSON.parse(content);
  } catch {
    return [];
  }
}

// Menyimpan data baru ke list
function saveOnuToFile(onu) {
  const list = readOnuList();

  const exists = list.some((item) => item.sn === onu.sn);
  if (!exists) {
    list.push(onu);
    fs.writeFileSync(ONU_FILE, JSON.stringify(list, null, 2));
    console.log(`✅ ONU disimpan: ${onu.sn}`);
  } else {
    console.log(`⚠️ ONU sudah ada: ${onu.sn}`);
  }
}

// Cek apakah SN sudah ada
function isSnExist(sn) {
  const list = readOnuList().filter((item) => item && item.sn);
  return list.some((item) => item.sn === sn);
}

function writeOnlySelectedOnu(filterFn) {
  const list = readOnuList();
  const filteredList = list.filter(filterFn);
  fs.writeFileSync(ONU_FILE, JSON.stringify(filteredList, null, 2));
}

module.exports = {
  readOnuList,
  saveOnuToFile,
  isSnExist,
  writeOnlySelectedOnu,
};
