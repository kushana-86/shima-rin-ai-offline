#!/usr/bin/env node
/**
 * 志摩凛命令行聊天客户端
 * 自动打开 Live2D 窗口 + 命令行输入
 * 
 * 用法：
 *   node scripts/cli-chat.js
 *   node scripts/cli-chat.js --no-live2d    # 不打开 Live2D
 *   node scripts/cli-chat.js --url http://127.0.0.1:3000
 */

const http = require("http");
const readline = require("readline");
const { exec } = require("child_process");
const path = require("path");

const args = process.argv.slice(2);
let serverUrl = "http://127.0.0.1:3000";
let openLive2d = true;

for (let i = 0; i < args.length; i++) {
  if (args[i] === "--url" && args[i + 1]) {
    serverUrl = args[i + 1].replace(/\/+$/, "");
    i++;
  }
  if (args[i] === "--no-live2d") {
    openLive2d = false;
  }
}

const API_URL = `${serverUrl}/api/chat`;
const LIVE2D_URL = `${serverUrl}/live2d-only.html`;

// ANSI 颜色
const C = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",
  cyan: "\x1b[36m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  magenta: "\x1b[35m",
  gray: "\x1b[90m",
  red: "\x1b[31m",
};

function formatTime() {
  return new Date().toLocaleTimeString("zh-CN", { hour12: false });
}

function openBrowser(url) {
  const platform = process.platform;
  let cmd;
  if (platform === "win32") {
    cmd = `start "" "${url}"`;
  } else if (platform === "darwin") {
    cmd = `open "${url}"`;
  } else {
    // Linux: 尝试 xdg-open, chromium, firefox
    cmd = `(xdg-open "${url}" || chromium "${url}" || chromium-browser "${url}" || firefox "${url}") 2>/dev/null &`;
  }
  exec(cmd, (err) => {
    if (err) {
      console.log(`${C.dim}  无法自动打开浏览器，请手动访问: ${url}${C.reset}`);
    }
  });
}

async function sendMessage(text) {
  return new Promise((resolve, reject) => {
    const url = new URL(API_URL);
    const postData = JSON.stringify({ input: text });

    const options = {
      hostname: url.hostname,
      port: url.port || 80,
      path: url.pathname,
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Length": Buffer.byteLength(postData),
      },
    };

    const req = http.request(options, (res) => {
      let data = "";
      res.on("data", (chunk) => { data += chunk; });
      res.on("end", () => {
        try {
          resolve(JSON.parse(data));
        } catch (e) {
          reject(new Error(`解析响应失败: ${data.slice(0, 100)}`));
        }
      });
    });

    req.on("error", (e) => reject(e));
    req.write(postData);
    req.end();
  });
}

async function checkServer() {
  return new Promise((resolve) => {
    const url = new URL(`${serverUrl}/api/bootstrap`);
    const req = http.request(
      { hostname: url.hostname, port: url.port, path: url.pathname, method: "GET", timeout: 3000 },
      (res) => {
        let data = "";
        res.on("data", (chunk) => { data += chunk; });
        res.on("end", () => {
          try { resolve(JSON.parse(data)); } catch { resolve(null); }
        });
      }
    );
    req.on("error", () => resolve(null));
    req.on("timeout", () => { req.destroy(); resolve(null); });
    req.end();
  });
}

async function main() {
  console.log("");
  console.log(`${C.cyan}  ╔══════════════════════════════════╗${C.reset}`);
  console.log(`${C.cyan}  ║${C.reset}  ${C.bold}志摩凛 AI 命令行聊天${C.reset}              ${C.cyan}║${C.reset}`);
  console.log(`${C.cyan}  ║${C.reset}  ${C.dim}Shima Rin CLI Chat${C.reset}               ${C.cyan}║${C.reset}`);
  console.log(`${C.cyan}  ╚══════════════════════════════════╝${C.reset}`);
  console.log("");
  console.log(`${C.dim}  连接: ${serverUrl}${C.reset}`);

  // 检查服务器
  process.stdout.write(`${C.dim}  检查服务...${C.reset}`);
  const bootstrap = await checkServer();
  if (!bootstrap) {
    console.log(`\r  ${C.yellow}⚠ 无法连接到 ${serverUrl}${C.reset}`);
    console.log(`${C.dim}  请先启动服务: npm start${C.reset}`);
    console.log("");
    process.exit(1);
  }

  const provider = bootstrap.runtime?.modelProvider || "offline";
  const mode = bootstrap.runtime?.offlineOnlyMode ? "离线" : provider;
  console.log(`\r  ${C.green}✓ 已连接${C.reset}  ${C.dim}模式: ${mode}${C.reset}`);

  // 自动打开 Live2D
  if (openLive2d) {
    console.log(`${C.dim}  正在打开 Live2D 角色...${C.reset}`);
    openBrowser(LIVE2D_URL);
  }

  console.log("");
  console.log(`${C.dim}  输入消息开始聊天，输入 /quit 退出${C.reset}`);
  console.log(`${C.dim}  快捷命令: /time /notes /diary /clear /help /live2d${C.reset}`);
  console.log("");

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: `${C.magenta}你 ${C.reset}`,
  });

  rl.prompt();

  rl.on("line", async (line) => {
    const input = line.trim();
    if (!input) {
      rl.prompt();
      return;
    }

    // 快捷命令
    if (input === "/quit" || input === "/exit" || input === "/q") {
      console.log(`\n${C.dim}  再见。${C.reset}\n`);
      process.exit(0);
    }

    if (input === "/clear") {
      console.clear();
      rl.prompt();
      return;
    }

    if (input === "/live2d") {
      openBrowser(LIVE2D_URL);
      console.log(`${C.dim}  已打开 Live2D 窗口${C.reset}`);
      rl.prompt();
      return;
    }

    if (input === "/help") {
      console.log(`
${C.bold}  快捷命令:${C.reset}
  ${C.cyan}/time${C.reset}     查看时间
  ${C.cyan}/notes${C.reset}    查看记事本
  ${C.cyan}/diary${C.reset}    写日记
  ${C.cyan}/live2d${C.reset}   打开 Live2D 窗口
  ${C.cyan}/clear${C.reset}    清屏
  ${C.cyan}/quit${C.reset}     退出
  ${C.cyan}/help${C.reset}     帮助
`);
      rl.prompt();
      return;
    }

    // 映射快捷命令到自然语言
    let message = input;
    if (input === "/time") message = "现在几点了";
    if (input === "/notes") message = "查看记事本";
    if (input === "/diary") message = "写日记";

    // 发送消息
    try {
      process.stdout.write(`${C.dim}  ...${C.reset}`);
      const result = await sendMessage(message);

      // 清除 "..."
      process.stdout.write("\r" + " ".repeat(20) + "\r");

      // 显示回复
      const time = formatTime();
      const source = result.source === "tool" ? "🔧" : result.source === "local" ? "📱" : "🤖";
      console.log(`${C.green}凛 ${C.dim}${time} ${source}${C.reset}`);
      console.log(`  ${result.reply}`);
      console.log("");

      // 显示技能标签
      if (result.activeSkill) {
        console.log(`${C.dim}  [Skill: ${result.activeSkill.label}]${C.reset}`);
      }
    } catch (error) {
      process.stdout.write("\r" + " ".repeat(20) + "\r");
      console.log(`${C.yellow}  ⚠ ${error.message}${C.reset}`);
    }

    rl.prompt();
  });

  rl.on("close", () => {
    console.log(`\n${C.dim}  再见。${C.reset}\n`);
    process.exit(0);
  });
}

main().catch((error) => {
  console.error(`启动失败: ${error.message}`);
  process.exit(1);
});
