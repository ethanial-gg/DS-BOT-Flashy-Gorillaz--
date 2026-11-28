
require('dotenv').config();

const {
    Client,
    GatewayIntentBits,
    SlashCommandBuilder,
    REST,
    Routes
} = require('discord.js');

const fs = require('node:fs');
const path = require('node:path');

const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

const ROSTERS = [
    'Main Roster',
    'Higher Roster',
    'Lower Roster'
];

const DATA_FILE = path.join(__dirname, 'rosters.json');

function loadData() {
    if (!fs.existsSync(DATA_FILE)) {
        fs.writeFileSync(DATA_FILE, JSON.stringify({ members: {} }, null, 4));
    }

    const savedData = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

    if (!savedData.members) {
        savedData.members = {};
    }

    return savedData;
}

const data = loadData();

function saveData() {
    fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 4));
}

// Check if someone has the roster manager role
async function hasRosterPermission(interaction) {
    const roleId = process.env.ROSTER_ROLE_ID;

    if (!roleId) {
        console.error('ROSTER_ROLE_ID is missing from .env!');
        return false;
    }

    const member = await interaction.guild.members.fetch(
        interaction.user.id
    );

    return member.roles.cache.has(roleId);
}

// Slash commands
const commands = [
    new SlashCommandBuilder()
        .setName('addplayer')
        .setDescription('Add a player to a clan roster')
        .addUserOption(option =>
            option.setName('player')
                .setDescription('Choose a player')
                .setRequired(true)
        )
        .addStringOption(option =>
            option.setName('roster')
                .setDescription('Choose their roster')
                .setRequired(true)
                .addChoices(
                    ...ROSTERS.map(roster => ({
                        name: roster,
                        value: roster
                    }))
                )
        ),

    new SlashCommandBuilder()
        .setName('removeplayer')
        .setDescription('Remove a player from their roster')
        .addUserOption(option =>
            option.setName('player')
                .setDescription('Choose the player to remove')
                .setRequired(true)
        ),

    new SlashCommandBuilder()
        .setName('rosters')
        .setDescription('View all clan rosters')
];

async function startBot() {
    const {
        DISCORD_TOKEN,
        CLIENT_ID,
        GUILD_ID
    } = process.env;

    if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) {
        throw new Error('Missing information in .env!');
    }

    const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);

    await rest.put(
        Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID),
        {
            body: commands.map(command => command.toJSON())
        }
    );

    console.log('SKIBDI SLASH COMMANDS OMGG REGISTERREDDDDDD');

    await client.login(DISCORD_TOKEN);
}

client.once('clientReady', () => {
    console.log(`Logged in as ${client.user.tag}!`);
});

client.on('interactionCreate', async interaction => {
    if (!interaction.isChatInputCommand()) return;

    try {
        // VIEW ALL ROSTERS
        // Everyone can use this command!
        if (interaction.commandName === 'rosters') {
            let message = '**LE ROSTERAZ B)** \n\n';

            for (const roster of ROSTERS) {
                const players = Object.entries(data.members)
                    .filter(([id, assignedRoster]) => assignedRoster === roster)
                    .map(([id]) => `<@${id}>`);

                message += `**${roster} (${players.length})**\n`;

                if (players.length === 0) {
                    message += 'Nobody yet!\n\n';
                } else {
                    message += players.join('\n') + '\n\n';
                }
            }

            return interaction.reply({
                content: message,
                allowedMentions: { parse: ['users'] }
            });
        }

        // ADMIN PERMISSION CHECK
        if (
            interaction.commandName === 'addplayer' ||
            interaction.commandName === 'removeplayer'
        ) {
            const hasPermission = await hasRosterPermission(interaction);

            if (!hasPermission) {
                return interaction.reply({
                    content: 'You do not have permission to manage rosters!',
                    ephemeral: true
                });
            }
        }

        // ADD PLAYER
        if (interaction.commandName === 'addplayer') {
            const player = interaction.options.getUser('player');
            const roster = interaction.options.getString('roster');

            if (data.members[player.id]) {
                return interaction.reply({
                    content: `${player} is already assigned to **${data.members[player.id]}**!`,
                    ephemeral: true
                });
            }

            data.members[player.id] = roster;
            saveData();

            return interaction.reply({
                content: `Successfully added ${player} to **${roster}**!`
            });
        }

        // REMOVE PLAYER
        if (interaction.commandName === 'removeplayer') {
            const player = interaction.options.getUser('player');
            const currentRoster = data.members[player.id];

            if (!currentRoster) {
                return interaction.reply({
                    content: `${player} isn't currently in any roster!`,
                    ephemeral: true
                });
            }

            delete data.members[player.id];
            saveData();

            return interaction.reply({
                content: `Successfully removed ${player} from **${currentRoster}**!`
            });
        }

    } catch (error) {
        console.error(error);

        if (!interaction.replied && !interaction.deferred) {
            return interaction.reply({
                content: 'Something went wrong while managing the roster.',
                ephemeral: true
            });
        }
    }
});

startBot().catch(console.error);