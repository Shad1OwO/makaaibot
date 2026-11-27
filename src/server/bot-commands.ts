import { SlashCommandBuilder } from "discord.js";

/** Single source of truth for the slash command catalogue shown in the UI. */
export function buildCommands() {
  const mod = new SlashCommandBuilder().setName("mod").setDescription("Moderate a member of this server");
  mod.addSubcommandGroup((group) => {
    group.setName("member").setDescription("Take action against a member");
    const actions = [
      { name: "ban", label: "Ban a member" },
      { name: "kick", label: "Kick a member" },
      { name: "timeout", label: "Time a member out" },
      { name: "warn", label: "Warn a member" },
    ] as const;
    for (const action of actions) {
      group.addSubcommand((sub) => {
        const command = sub
          .setName(action.name)
          .setDescription(action.label)
          .addUserOption((option) =>
            option.setName("user").setDescription("Member to act on").setRequired(true),
          )
          .addStringOption((option) =>
            option.setName("reason").setDescription("Reason for this action").setMaxLength(320),
          );
        if (action.name === "timeout") {
          command.addStringOption((option) =>
            option.setName("duration").setDescription("Duration like 10m, 1h, 1d (default 10m)").setMaxLength(12),
          );
        }
        return command;
      });
    }
    return group;
  });
  mod.addSubcommand((sub) =>
    sub
      .setName("history")
      .setDescription("Show a member's moderation history")
      .addUserOption((option) => option.setName("user").setDescription("Member to look up").setRequired(true)),
  );
  const summarize = new SlashCommandBuilder()
    .setName("summarize")
    .setDescription("Read the previous messages in this channel and summarise them")
    .addIntegerOption((option) =>
      option
        .setName("messages")
        .setDescription("How many previous messages to read (2-200, default 20)")
        .setMinValue(2)
        .setMaxValue(200)
        .setRequired(false),
    )
    .addBooleanOption((option) =>
      option
        .setName("private")
        .setDescription("Only show the summary to you (default: post it in the channel)")
        .setRequired(false),
    );
  const draw = new SlashCommandBuilder()
    .setName("draw")
    .setDescription("Draw tarot cards and interpret them")
    .addStringOption((option) =>
      option
        .setName("spread")
        .setDescription("How many cards to draw")
        .addChoices(
          { name: "One card", value: "single" },
          { name: "Past - Present - Future", value: "three" },
          { name: "Cross (5 cards)", value: "five" },
          { name: "Horseshoe (7 cards)", value: "seven" },
          { name: "Full deck (78 cards)", value: "deck" },
        )
        .setRequired(false),
    )
    .addStringOption((option) =>
      option
        .setName("question")
        .setDescription("What are you asking the cards?")
        .setMaxLength(200)
        .setRequired(false),
    )
    .addBooleanOption((option) =>
      option
        .setName("reversed")
        .setDescription("Allow reversed cards (default: on, 50% chance each)")
        .setRequired(false),
    )
    .addIntegerOption((option) =>
      option
        .setName("rate")
        .setDescription("Percent chance a card is reversed, 0-100 (default: 50)")
        .setMinValue(0)
        .setMaxValue(100)
        .setRequired(false),
    )
    .addBooleanOption((option) =>
      option.setName("private").setDescription("Only show the reading to you").setRequired(false),
    );
  const crab = new SlashCommandBuilder().setName("crab").setDescription("CrabLouge control panel");
  return [mod.toJSON(), summarize.toJSON(), draw.toJSON(), crab.toJSON()];
}