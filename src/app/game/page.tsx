import GameClient from "@/game/GameClient";

export const metadata = {
  title: "ZARQ — Vertical Slice",
  description: "Playable tactical battle royale prototype with adaptive bots and a polygon shrinking zone.",
};

export default function GamePage() {
  return <GameClient />;
}
