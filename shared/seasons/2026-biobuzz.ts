import type { Season } from "../season.ts";

/**
 * BIOBUZZ, 2026-27. Points are from Table 10-2 of the competition manual; RP thresholds are from
 * Table 10-3 ("All Other Events" and Regional Championships). The FIRST Championship thresholds
 * were still "TBA" when this was written. Checked against manual version TU16 on 2027-01-01.
 *
 * A match has 40 pollen and 8 nectar of each colour (section 9.8). Robots may not control the other
 * alliance's nectar (G408), so 48 balls is the most one alliance can use. The garden also counts the
 * other colour, which makes 56.
 *
 * FTCScout numbers per-robot results 1 and 2; those line up with station One and Two.
 */
export const biobuzz: Season = {
  year: 2026,
  name: "BIOBUZZ",
  carry: { limit: 4, rule: "G407" },
  fields: [
    { id: "autoLeave", label: "Leave", phase: "auto", kind: "toggle", points: 3 },
    { id: "autoPark", label: "Park", phase: "auto", kind: "toggle", points: 5 },
    { id: "autoTips", label: "Hive tips", phase: "auto", kind: "count", points: 20, max: 10,
      hint: "Credit the robot that did most of the work" },
    { id: "autoLaunched", label: "Launched", phase: "auto", kind: "count", max: 100,
      hint: "Balls that landed in the cell" },
    { id: "teleTips", label: "Hive tips", phase: "teleop", kind: "count", points: 20, max: 20,
      hint: "Credit the robot that did most of the work" },
    { id: "teleLaunched", label: "Launched", phase: "teleop", kind: "count", max: 300,
      hint: "Balls that landed in the cell" },
    { id: "cellLeft", label: "Left in cell", phase: "teleop", kind: "count", points: 2, max: 48,
      hint: "Balls still in the up-facing cell at the end" },
    { id: "flower", label: "Flower balls", phase: "teleop", kind: "count", points: 2, max: 48,
      hint: "Only in flowers your alliance owned at the end" },
    { id: "nectarBonus", label: "Bottom nectar", phase: "teleop", kind: "count", points: 5, max: 4,
      hint: "Flowers where this robot's nectar was lowest" },
    { id: "garden", label: "Garden", phase: "teleop", kind: "count", points: 1, max: 56 },
    { id: "telePark", label: "Park", phase: "teleop", kind: "toggle", points: 5 },
    { id: "driving", label: "Driving", phase: "observe", kind: "rating", max: 5 },
    { id: "defense", label: "Defense", phase: "observe", kind: "rating", max: 5,
      hint: "Leave at 0 if they did not play any" },
    { id: "fouls", label: "Fouls", phase: "observe", kind: "count", max: 30 },
    { id: "broke", label: "Broke down", phase: "observe", kind: "toggle" },
    { id: "noShow", label: "No show", phase: "observe", kind: "toggle",
      hint: "Keeps this match out of their averages" },
  ],
  checks: [
    { label: "Auto leave", fields: ["autoLeave"], scope: "robot",
      official: (s, i) => s[i === 0 ? "autoLeave1" : "autoLeave2"]! / 3 },
    { label: "Auto park", fields: ["autoPark"], scope: "robot",
      official: (s, i) => s[i === 0 ? "autoParkPoints1" : "autoParkPoints2"]! / 5 },
    { label: "TeleOp park", fields: ["telePark"], scope: "robot",
      official: (s, i) => s[i === 0 ? "dcParkPoints1" : "dcParkPoints2"]! / 5 },
    { label: "Auto tips", fields: ["autoTips"], scope: "alliance", official: (s) => s.autoHiveTips },
    { label: "TeleOp tips", fields: ["teleTips"], scope: "alliance", official: (s) => s.dcHiveTips },
    { label: "Left in cell", fields: ["cellLeft"], scope: "alliance", official: (s) => s.dcHivePollenNectar },
    { label: "Garden", fields: ["garden"], scope: "alliance", official: (s) => s.dcGardenPollenNectar },
  ],
  scoreFields: [
    "autoLeave1", "autoLeave2", "autoParkPoints1", "autoParkPoints2", "autoHiveTips",
    "dcHiveTips", "dcHivePollenNectar", "dcFlowerPoints", "dcGardenPollenNectar",
    "dcParkPoints1", "dcParkPoints2", "autoLeavePoints", "autoParkPoints", "dcParkPoints",
    "tips", "autoPoints", "dcPoints", "penaltyPointsByOpp", "totalPointsNp", "totalPoints",
  ],
  bonusRp: [
    { label: "Swarm", earned: (s) => s.autoLeavePoints! + s.autoParkPoints! + s.dcParkPoints! >= 16 },
    { label: "Pollinator 1", earned: (s) => s.tips! >= 4 },
    { label: "Pollinator 2", earned: (s) => s.tips! >= 7 },
  ],
};
