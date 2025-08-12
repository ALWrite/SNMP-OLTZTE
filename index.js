const { Telegraf, Markup, session } = require("telegraf");
require("dotenv").config();
const figlet = require("figlet");
const chalk = require("chalk");
const telnet = require("./telnetUtils");
const {
  readOnuList,
  saveOnuToFile,
  isSnExist,
  writeOnlySelectedOnu,
} = require("./utils");
const { default: axios } = require("axios");

const bot = new Telegraf(process.env.BOT_TOKEN);
bot.use(session());
bot.use((ctx, next) => {
  if (ctx.session === undefined) ctx.session = {};
  return next();
});
// start
const adminId = [6853957462, 2123211500, 5786283906]; // ID admin
const teknisiId = [64269862389]; // ID teknisi
const allowedIds = [...adminId, ...teknisiId];
bot.start(async (ctx) => {
  const userId = ctx.from.id;
  ctx.session = {};

  if (!allowedIds.includes(userId)) {
    await ctx.reply(
      "⛔ Kamu tidak memiliki akses ke bot ini 😏😜😏.",
      Markup.inlineKeyboard([
        [Markup.button.url("👨‍💻 Hubungi admin untuk akses", "t.me/AlWriteX")],
      ])
    );
    await ctx.telegram.sendMessage(
      6853957462,
      `👨‍💻 ${ctx.from.first_name} (${ctx.from.id}) mencoba menggunakan bot ini.`
    );
    return;
  }

  try {
    const buttons = [];

    // Admin Button
    if (adminId.includes(userId)) {
      await telnet.connect();
      buttons.push([
        Markup.button.callback("🔧 Show onu un", "cmd_create_onu"),
      ]),
        buttons.push([
          Markup.button.callback("👀 Cek Redaman", "cmd_redaman_onu"),
        ]);
    }

    // Teknisi Button
    if (teknisiId.includes(userId)) {
      buttons.push([
        Markup.button.callback("👀 Cek Redaman", "cmd_redaman_onu"),
      ]);
    }

    await ctx.reply(
      `📡 Terhubung ke OLT sebagai ${
        adminId.includes(userId) ? "Admin" : "Teknisi"
      }.\nPilih perintah:`,
      Markup.inlineKeyboard(buttons)
    );
  } catch (err) {
    console.error("❌ Gagal terhubung ke OLT:", err);
    await ctx.reply("⚠️ Gagal menghubungkan ke OLT.");
  }
});

// Handle tombol
bot.action(/cmd_(.+)/, async (ctx) => {
  const command = ctx.match[1];

  if (command === "show") {
    let output1 = await telnet.sendCommand("show card");
    ctx.reply(`📤 Output:\n\`\`\`\n${output1}\n\`\`\``, {
      parse_mode: "Markdown",
    });
  } else if (command === "create_onu") {
    const soutput = await telnet.sendCommand("show gpon onu un");

    const lines = soutput.split("\n");
    const onuData = [];

    for (const line of lines) {
      const match = line.match(
        /gpon-onu_1\/(\d+)\/(\d+):(\d+)\s+([A-Z0-9]+)\s+(online|offline|unknown)/i
      );

      if (match) {
        const onu = {
          frame: "1",
          slot: match[1],
          pon: match[2],
          index: match[3],
          sn: match[4],
          state: match[5].toLowerCase(),
        };

        onuData.push(onu);

        if (!isSnExist(onu.sn)) {
          console.log(`SN ${onu.sn} belum ada di database. Menyimpan...`);
          saveOnuToFile(onu);
        } else {
          console.log(
            `SN ${onu.sn} sudah ada di database. Tidak disimpan ulang.`
          );
        }
      }
    }

    const buttons = onuData.map((onu) => [
      Markup.button.callback(
        `🔧 1/${onu.slot}/${onu.pon}:${onu.index} (${onu.sn})`,
        `onu_detail_${onu.slot}_${onu.pon}_${onu.index}`
      ),
    ]);

    ctx.editMessageText(`📤 Output:\n\`\`\`\n${soutput}\n\`\`\``, {
      parse_mode: "Markdown",
      reply_markup: {
        inline_keyboard: buttons,
      },
    });
  } else if (command === "redaman_onu") {
    ctx.editMessageText(
      "Silahkan pilih PON yang ingin di lihat redaman modemnya",
      {
        reply_markup: {
          inline_keyboard: [
            [
              Markup.button.callback("SLOT 1", "slot_detail_1"),
              Markup.button.callback("SLOT 2", "slot_detail_2"),
            ],
          ],
        },
      }
    );
  }
});
// Handle perintah detail onu
bot.action(/^onu_detail_(.+)/, async (ctx) => {
  try {
    const rawIndex = ctx.match[1];
    const [slot, pon, index] = rawIndex.split("_");

    const list = readOnuList();

    const matchIndex = list.findIndex(
      (onu) =>
        onu.frame === "1" &&
        onu.slot === slot &&
        onu.pon === pon &&
        onu.index === index
    );

    if (matchIndex !== -1) {
      const selectedOnu = list[matchIndex];

      // Ambil data onu_id kosong dari API
      const response = await axios.get(
        `http://localhost:8081/api/v1/board/${slot}/pon/${pon}/onu_id/empty`
      );

      const availableOnuIds = response.data?.data || [];
      const pickedOnuId =
        availableOnuIds.length > 0
          ? availableOnuIds[0].onu_id
          : "❌ Tidak tersedia";

      const detail = `📋 Detail ONU:
SN     : ${selectedOnu.sn}
State  : ${selectedOnu.state}
Frame  : ${selectedOnu.frame}
Slot   : ${selectedOnu.slot}
PON    : ${selectedOnu.pon}
Index  : ${selectedOnu.index}
✅ ONU ID Kosong (tersedia): ${pickedOnuId}`;

      await ctx.editMessageText(detail);

      await ctx.editMessageReplyMarkup({
        inline_keyboard: [
          [
            Markup.button.callback(
              "Script 5G",
              `script_5g_${selectedOnu.sn}_${selectedOnu.slot}_${selectedOnu.pon}_${pickedOnuId}`
            ),
          ],
          [Markup.button.callback("Script Biasa", "script_biasa")],
        ],
      });
    } else {
      await ctx.reply("❌ Data ONU tidak ditemukan.");
    }
  } catch (err) {
    console.error(err);
    await ctx.reply("⚠️ Terjadi kesalahan saat mengambil detail ONU.");
    await ctx.answerCbQuery("Error");
  }
});

// Handle perintah script 5g
bot.action(/^script_5g_(.+)_(.+)_(.+)_(.+)/, async (ctx) => {
  const [sn, slot, pon, onu_id] = [
    ctx.match[1],
    ctx.match[2],
    ctx.match[3],
    ctx.match[4],
  ];

  // Simpan data sementara ke session
  ctx.session = ctx.session || {};
  ctx.session.script5g = { sn, slot, pon, onu_id };

  await ctx.reply(
    `📝 Masukkan nama untuk interface ONU (contoh: geprek-grobogan@rambo.net)\n preview script \`\`\`\ncon t
interface gpon-olt_1/${slot}/${pon}
 onu ${onu_id} type ALL-ONT sn ${sn}
!
interface gpon-onu_1/${slot}/${pon}:${onu_id}
  name contoh
  tcont 1 name uuu profile server
  tcont 1 gap mode0
  gemport 1 name iii tcont 1
  service-port 1 vport 1 user-vlan 240 vlan 240 
  service-port 2 vport 1 user-vlan 100 vlan 100
!
pon-onu-mng gpon-onu_1/${slot}/${pon}:${onu_id}
  service ServiceName gemport 1 cos 7 vlan 240
  service Service gemport 1 cos 0 vlan 100
  vlan port veip_1 mode hybrid
  tr069-mgmt 1 acs http://192.168.120.254:7547/web/tr069 validate basic username acs password acs
end
wr\`\`\``,
    { parse_mode: "Markdown" }
  );
});

// Handle perintah script biasa
bot.action("script_biasa", async (ctx) => {});
// Handle perintah redaman slot 1
bot.action("slot_detail_1", async (ctx) => {
  const ponButtons = [];
  for (let i = 1; i <= 16; i += 4) {
    ponButtons.push([
      Markup.button.callback(`PON ${i}`, `pon_${i}`),
      Markup.button.callback(`PON ${i + 1}`, `pon_${i + 1}`),
      Markup.button.callback(`PON ${i + 2}`, `pon_${i + 2}`),
      Markup.button.callback(`PON ${i + 3}`, `pon_${i + 3}`),
    ]);
  }

  await ctx.editMessageReplyMarkup({
    inline_keyboard: ponButtons,
  });
});

// pon slot 1
async function loadPonData(ctx, pon, page) {
  const url = `http://localhost:8081/api/v1/paginate/board/1/pon/${pon}?limit=10&page=${page}`;

  try {
    const response = await axios.get(url);
    const result = response.data;
    if (result.code === 500) {
      await ctx.answerCbQuery("📄 Ini sudah halaman terakhir.", {
        show_alert: true,
      });
      return;
    }

    const data = result.data;
    const totalPages = result.page_count;
    const totalRows = result.total_rows;

    // Jika halaman melebihi batas
    if (page > totalPages) {
      await ctx.answerCbQuery("📄 Ini sudah halaman terakhir.", {
        show_alert: true,
      });
      return;
    }

    // Tampilkan jika data kosong
    if (!Array.isArray(data) || data.length === 0) {
      await ctx.editMessageText(`📭 Tidak ada data di halaman ${page}.`, {
        ...Markup.inlineKeyboard([
          [
            Markup.button.callback("⬅️ Sebelumnya", `last_${pon}_${page}`),
            Markup.button.callback("➡️ Selanjutnya", `next_${pon}_${page}`),
          ],
          [Markup.button.callback("🔙 Kembali", "slot_detail_1")],
        ]),
      });
      return;
    }

    // Buat isi pesan
    const resultText =
      `📡 *Data PON ${pon}* - Halaman ${page}/${totalPages}\n📊 Total Data: ${totalRows}\n\n` +
      data
        .map(
          (item, i) =>
            `${i + 1}. 👤 *${item.name}*\n` +
            `🔢 SN: \`${item.serial_number}\`\n` +
            `📶 RX Power: *${item.rx_power} dBm*\n` +
            `🟢 Status: *${item.status}*\n`
        )
        .join("\n");

    // Tampilkan pesan dengan tombol
    await ctx.editMessageText(resultText, {
      parse_mode: "Markdown",
      ...Markup.inlineKeyboard([
        [
          Markup.button.callback("⬅️ Sebelumnya", `last_${pon}_${page}`),
          Markup.button.callback("➡️ Selanjutnya", `next_${pon}_${page}`),
        ],
        [Markup.button.callback("🔙 Kembali", "slot_detail_1")],
      ]),
    });
  } catch (err) {
    if (err.response && err.response.status === 500) {
      await ctx.answerCbQuery("❌ Terjadi kesalahan server (500).", {
        show_alert: true,
      });
    } else {
      await ctx.answerCbQuery("⚠️ Gagal mengambil data.", {
        text: "📄 Ini sudah halaman terakhir.",
        show_alert: true,
      });
    }
  }
}

bot.action(/^pon_(\d+)$/, async (ctx) => {
  const pon = ctx.match[1];
  const page = 1;
  await loadPonData(ctx, pon, page);
});

// Handler untuk tombol Selanjutnya
bot.action(/^next_(\d+)_(\d+)$/, async (ctx) => {
  const pon = ctx.match[1];
  const page = parseInt(ctx.match[2]) + 1;
  await loadPonData(ctx, pon, page);
});

// Handler untuk tombol Sebelumnya
bot.action(/^last_(\d+)_(\d+)$/, async (ctx) => {
  const pon = ctx.match[1];
  let page = parseInt(ctx.match[2]) - 1;
  if (page < 1) page = 1;
  await loadPonData(ctx, pon, page);
});
// Handle custom perintah
bot.on("text", async (ctx) => {
  // Jika sedang menjalankan script5g
  if (ctx.session?.script5g) {
    const { sn, slot, pon, onu_id } = ctx.session.script5g;
    const inputName = ctx.message.text;

    const script = `con t
interface gpon-olt_1/${slot}/${pon}
 onu ${onu_id} type ALL-ONT sn ${sn}
!
interface gpon-onu_1/${slot}/${pon}:${onu_id}
  name ${inputName}
  tcont 1 name uuu profile server
  tcont 1 gap mode0
  gemport 1 name iii tcont 1
  service-port 1 vport 1 user-vlan 240 vlan 240 
  service-port 2 vport 1 user-vlan 100 vlan 100
!
pon-onu-mng gpon-onu_1/${slot}/${pon}:${onu_id}
  service ServiceName gemport 1 cos 7 vlan 240
  service Service gemport 1 cos 0 vlan 100
  vlan port veip_1 mode hybrid
  tr069-mgmt 1 acs http://192.168.120.254:7547/web/tr069 validate basic username acs password acs
end
wr`;

    try {
      await telnet.sendCommand(script);
      writeOnlySelectedOnu((onu) => onu.sn !== sn);
      await ctx.reply(`📤 Output:\n\`\`\`\n${script}\n\`\`\``, {
        parse_mode: "Markdown",
        inlineKeyboard: [
          [Markup.button.callback("🔎 Show onu uncfg", "cmd_create_onu")],
        ],
      });
    } catch (err) {
      console.error(err);
      await ctx.reply("❌ Gagal mengirim script ke OLT.");
    }

    delete ctx.session.script5g;
  }
});

bot.launch();
console.log("🤖 Bot is running...");
console.log(chalk.green("Success!"));
figlet("OLT Grobogan", (err, data) => {
  if (err) return;
  console.log(chalk.cyan(data));
});
