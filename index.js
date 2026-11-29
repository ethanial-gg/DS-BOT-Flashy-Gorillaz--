
require('dotenv').config();

const fs = require('fs');
const path = require('path');

const {
    Client,
    GatewayIntentBits,
    Events,
    REST,
    Routes,
    SlashCommandBuilder,
    PermissionFlagsBits,
    EmbedBuilder
} = require('discord.js');

const client = new Client({
    intents: [GatewayIntentBits.Guilds]
});

const TOKEN = process.env.DISCORD_TOKEN;
const CLIENT_ID = process.env.CLIENT_ID;

const DATA_FILE = path.join(__dirname, 'rosters.json');

const ROSTERS = [
    'Main Roster',
    'Higher Roster',
    'Lower Roster'
];

// ------------------------------
// DATA STORAGE
// ------------------------------

function loadData() {
    if (!fs.existsSync(DATA_FILE)) {
        return { guilds: {} };
    }

    try {
        const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));

        // Migrate the old shared roster format.
        if (data.members && !data.guilds) {
            console.log('Old roster format detected.');

            const migratedGuilds = {};

            if (process.env.GUILD_ID) {
                migratedGuilds[process.env.GUILD_ID] = {
                    members: data.members
                };

                console.log(
                    'Migrated old roster data into server:',
                    process.env.GUILD_ID
                );
            } else {
                console.log(
                    'No GUILD_ID found. Old roster assignments were not migrated.'
                );
            }

            return { guilds: migratedGuilds };
        }

        if (!data.guilds || typeof data.guilds !== 'object') {
            return { guilds: {} };
        }

        return data;
    } catch (error) {
        console.error('Could not load roster data:', error);
        return { guilds: {} };
    }
}

function saveData(data) {
    fs.writeFileSync(
        DATA_FILE,
        JSON.stringify(data, null, 4)
    );
}

function getGuildData(data, guildId) {
    if (!data.guilds[guildId]) {
        data.guilds[guildId] = {
            members: {}
        };
    }

    if (!data.guilds[guildId].members) {
        data.guilds[guildId].members = {};
    }

    return data.guilds[guildId];
}

// ------------------------------
// SLASH COMMANDS
// ------------------------------

const commands = [

    new SlashCommandBuilder()
        .setName('addplayer')
        .setDescription('Add a player to a roster.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addUserOption(option =>
            option
                .setName('player')
                .setDescription('The player to add.')
                .setRequired(true)
        )
        .addStringOption(option =>
            option
                .setName('roster')
                .setDescription('Choose a roster.')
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
        .setDescription('Remove a player from their roster.')
        .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
        .addUserOption(option =>
            option
                .setName('player')
                .setDescription('The player to remove.')
                .setRequired(true)
        ),

    new SlashCommandBuilder()
        .setName('rosters')
        .setDescription('View all server rosters.'),

    new SlashCommandBuilder()
        .setName('myrosters')
        .setDescription('Check your own roster.'),

    new SlashCommandBuilder()
        .setName('playerrosters')
        .setDescription('Check a player roster.')
        .addUserOption(option =>
            option
                .setName('player')
                .setDescription('The player to check.')
                .setRequired(true)
        )

].map(command => command.toJSON());

// ------------------------------
// REGISTER COMMANDS
// ------------------------------

async function registerCommands() {
    const rest = new REST({ version: '10' }).setToken(TOKEN);

    console.log('Registering global commands...');

    await rest.put(
        Routes.applicationCommands(CLIENT_ID),
        { body: commands }
    );

    console.log('Global commands registered successfully!');
}

// ------------------------------
// BOT READY
// ------------------------------

client.once(Events.ClientReady, async readyClient => {
    console.log(`Logged in as ${readyClient.user.tag}`);

    try {
        await registerCommands();
    } catch (error) {
        console.error('Command registration failed:', error);
    }
});

// ------------------------------
// INTERACTION HANDLER
// ------------------------------

client.on(Events.InteractionCreate, async interaction => {
    if (!interaction.isChatInputCommand()) return;

    if (!interaction.guildId) {
        return interaction.reply({
            content: 'This command only works inside a server.',
            ephemeral: true
        });
    }

    const data = loadData();
    const guildData = getGuildData(data, interaction.guildId);
    const members = guildData.members;

    // --------------------------
    // ADD PLAYER
    // --------------------------

    if (interaction.commandName === 'addplayer') {
        if (!interaction.memberPermissions?.has(
            PermissionFlagsBits.ManageGuild
        )) {
            return interaction.reply({
                content: 'You need Manage Server permission to do that.',
                ephemeral: true
            });
        }

        const player = interaction.options.getUser('player');
        const roster = interaction.options.getString('roster');

        if (members[player.id]) {
            return interaction.reply({
                content:
                    `${player.username} is already in **${members[player.id]}**! Remove them first.`,
                ephemeral: true
            });
        }

        members[player.id] = roster;
        saveData(data);

        return interaction.reply({
            content: `Successfully added **${player.username}** to **${roster}**!`
        });
    }

    // --------------------------
    // REMOVE PLAYER
    // --------------------------

    if (interaction.commandName === 'removeplayer') {
        if (!interaction.memberPermissions?.has(
            PermissionFlagsBits.ManageGuild
        )) {
            return interaction.reply({
                content: 'You need Manage Server permission to do that.',
                ephemeral: true
            });
        }

        const player = interaction.options.getUser('player');

        if (!members[player.id]) {
            return interaction.reply({
                content: `${player.username} is not in a roster.`,
                ephemeral: true
            });
        }

        const oldRoster = members[player.id];

        delete members[player.id];
        saveData(data);

        return interaction.reply({
            content: `Removed **${player.username}** from **${oldRoster}**!`
        });
    }

    // --------------------------
    // VIEW ALL ROSTERS
    // --------------------------

    if (interaction.commandName === 'rosters') {
        const embed = new EmbedBuilder()
            .setTitle('Server Rosters')
            .setColor(0x3498db);

        for (const roster of ROSTERS) {
            const players = Object.entries(members)
                .filter(([id, assignedRoster]) => assignedRoster === roster)
                .map(([id]) => `<@${id}>`);

            embed.addFields({
                name: `${roster} (${players.length})`,
                value: players.length > 0
                    ? players.join('\n')
                    : 'No players yet.'
            });
        }

        return interaction.reply({
            embeds: [embed]
        });
    }

    // --------------------------
    // MY ROSTER
    // --------------------------

    if (interaction.commandName === 'myrosters') {
        const roster = members[interaction.user.id];

        return interaction.reply({
            content: roster
                ? `You are in **${roster}**!`
                : 'You are not currently assigned to a roster.',
            ephemeral: true
        });
    }

    // --------------------------
    // CHECK PLAYER ROSTER
    // --------------------------

    if (interaction.commandName === 'playerrosters') {
        const player = interaction.options.getUser('player');
        const roster = members[player.id];

        return interaction.reply({
            content: roster
                ? `**${player.username}** is in **${roster}**!`
                : `**${player.username}** is not in a roster.`,
            ephemeral: true
        });
    }
});

// ------------------------------
// START BOT
// ------------------------------

if (!TOKEN || !CLIENT_ID) {
    console.error('Missing DISCORD_TOKEN or CLIENT_ID in environment variables.');
    process.exit(1);
}

client.login(TOKEN);
