const { Telnet } = require("telnet-client");
require("dotenv").config();

class TelnetSession {
  constructor() {
    this.connection = new Telnet();
    this.connected = false;
  }

  async connect() {
    if (this.connected) return;

    const params = {
      host: process.env.TELNET_IP,
      port: 23,
      shellPrompt: "",
      timeout: 5000,
      negotiationMandatory: false,
      debug: false,
    };

    try {
      await this.connection.connect(params);
      console.log("✅ Telnet connected", process.env.TELNET_IP);

      await this.connection.send("", { timeout: 1000 });
      await this.connection.send(process.env.TELNET_USER, { timeout: 1000 });
      await this.connection.send(process.env.TELNET_PASS, { timeout: 1000 });

      this.connected = true;
    } catch (err) {
      console.error("❌ Telnet connection failed:", err.message);
    }
  }

  async sendCommand(cmd) {
    if (!this.connected) await this.connect();

    try {
      const response = await this.connection.send(cmd, { timeout: 3000 });
      return response;
    } catch (err) {
      return `❌ Gagal kirim perintah: ${err.message}`;
    }
  }

  // end() {
  //   this.connection.end();
  //   this.connected = false;
}

module.exports = new TelnetSession();
