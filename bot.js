const { Client, GatewayIntentBits, EmbedBuilder } = require('discord.js');
require('dotenv').config();

const client = new Client({ 
    intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMembers, GatewayIntentBits.Messages, GatewayIntentBits.MessageContent] 
});

// ข้อมูลร้านค้า
const STORE_INFO = {
    promptPayId: "08X-XXXXXXX", // <--- เปลี่ยนเลขเบอร์พร้อมเพย์ของคุณตรงนี้
    qrImage: "./qr.png", 
    adminIds: [] 
};

let pendingSlips = {}; 

client.once('ready', () => {
    console.log(`Logged in as ${client.user.tag}!`);
});

client.on('messageCreate', async message => {
    if (message.author.bot) return;

    const args = message.content.split(' ').slice(1);
    const command = args[0]?.toLowerCase();

    // 1. คำสั่ง /topup
    if (command === 'topup' || command === 'เติมเงิน') {
        const embed = new EmbedBuilder()
            .setTitle('💳 เติมเงินผ่าน PromptPay')
            .setDescription('กรุณาสแกน QR ด้านล่าง หรือโอนเข้าเบอร์: **' + STORE_INFO.promptPayId + '**\n\nหลังจากโอนแล้ว กรุณาพิมพ์คำสั่ง `/verify <amount>` เพื่อส่งรูปสลิป')
            .setImage('attachment://qr.png')
            .setColor('#FFD700');

        await message.reply({ embeds: [embed], files: [{ attachment: STORE_INFO.qrImage, name: 'qr.png' }] });
        return;
    }

    // 2. คำสั่ง /verify
    if (command === 'verify') {
        const amount = parseFloat(args[1]);
        if (!amount || amount <= 0) {
            return message.reply("❌ กรุณาใส่จำนวนเงิน เช่น `/verify 100`");
        }

        await message.channel.send("📸 กรุณาลากรูปสลิปมาวางที่นี่เพื่อตรวจสอบ...");
        
        const filter = m => m.author.id === message.author.id && m.attachments.size > 0;
        const collector = message.channel.createMessageCollector({ filter, time: 60000 });

        collector.on('collect', async attachmentMsg => {
            const attachment = attachmentMsg.attachments.first();
            
            pendingSlips[message.author.id] = {
                userId: message.author.id,
                username: message.author.username,
                amount: amount,
                imageUrl: attachment.url,
                timestamp: Date.now()
            };

            await attachmentMsg.react('⏳'); 
            
            triggerGithubAction(message.author.id, amount);
        });

        collector.on('end', collected => {
            if (collected.size === 0) {
                message.channel.send("⌛️ เวลาหมดลงแล้ว ระบบจึงไม่ตรวจสอบสลิป");
                delete pendingSlips[message.author.id];
            }
        });
    }
    
    async function triggerGithubAction(userId, amount) {
        try {
            const response = await fetch(`https://api.github.com/repos/${process.env.GITHUB_REPO_NAME}/actions/workflows/check_slip.yml/dispatches`, {
                method: 'POST',
                headers: {
                    'Authorization': `token ${process.env.GITHUB_TOKEN}`,
                    'Accept': 'application/vnd.github.v3+json',
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    ref: 'main',
                    inputs: {
                        userId: userId,
                        amount: amount.toString(),
                        imageUrl: pendingSlips[userId].imageUrl
                    }
                })
            });
            if(response.ok) console.log(`Triggered check for user ${userId}`);
            else console.error("Failed to trigger GitHub Action", response.statusText);
        } catch (e) {
            console.error(e);
        }
    }
});

client.login(process.env.DISCORD_BOT_TOKEN);
