// Selbst gezeichnete Pixelbilder (12 × 12). Ein Zeichen = ein Pixel:
// . leer · X Hauptfarbe · x dunkler · o heller · k fast schwarz · w weiß · übrige siehe FIXED
export const COLORS: Record<string, string> = {
  wood: "#a87842", stone: "#8b8b92", iron: "#d8d8dc", gold: "#f2c53d", diamond: "#4fd8d2", emerald: "#35c46a", steel: "#8fa3b8",
  silver: "#b9c0ca", copper: "#c9763f", netherite: "#544b52", obsidian: "#3a2a5c", coal: "#3d3d45", red: "#d8342f", milk: "#f4f4f0",
  water: "#3f76e4", glass: "#bfe3ee", potion: "#c04fd0", bone: "#ece6d0", snow: "#eef6fb",
  dirt: "#8a5f3f", grass: "#5fa84a", sand: "#e3d29a", gravel: "#857f7d", lava: "#f0701e", nether: "#6f2b2b", tnt: "#d1432f",
  pumpkin: "#e0851f", melon: "#7fb238", glow: "#f5cf74", clay: "#a4a9b8", purple: "#8a3fd1", debris: "#6b4a3f",
};
export const FIXED: Record<string, string> = {
  k: "#1c1a22", w: "#ffffff", b: "#8a5a2e", p: "#f29cb0", q: "#d9748c", g: "#5c5c66", r: "#d8342f", y: "#f2c53d", n: "#5a3a22",
  G: "#4c9a3f", O: "#f0701e", V: "#8a3fd1", v: "#b77cf0", D: "#3a2a5c", c: "#ece6d0", s: "#c9c9d2",
};

/** Motiv → [Standardfarbe, Zeilen] */
export const SPRITES: Record<string, [string, string[]]> = {
  pickaxe: ["steel", ["...oXXXx....", "..oXXXXXx...", ".......bXx..", "......nbXXx.", ".....nb.XXx.", "....nb..XXx.", "...nb...XXx.", "..nb....Xx..", ".nb.....x...", "nb..........", "b...........", "............"]],
  sword: ["iron", [".........oXX", "........oXXx", ".......oXXx.", "......oXXx..", ".....oXXx...", ".g..oXXx....", ".gg.XXx.....", "..ggXx......", "...gg.......", "..nbgg......", ".nb..g......", "nb.........."]],
  gem: ["diamond", ["............", "...oooooo...", "..owwXXXXx..", ".owwXXXXXXx.", ".oXXXXXXXXx.", ".xxxxxxxxxx.", "..oXXXXXXx..", "...oXXXXx...", "....oXXx....", ".....xx.....", "............", "............"]],
  ingot: ["iron", ["............", "............", "............", "....oooooooo", "...owwXXXXXx", "..oXXXXXXXxx", ".ooooooooxxx", ".XXXXXXXXxx.", ".XXXXXXXXx..", ".xxxxxxxx...", "............", "............"]],
  dust: ["red", ["............", "............", "............", ".....oX.....", "...X.XXx....", "....oXXX.x..", "..oXXwXXx...", ".oXXXXXXXx..", "oXXwXXXXXXx.", ".xxXXXXXxx..", "...xxxxx....", "............"]],
  bone: ["bone", ["........XX..", "........XXx.", ".......oXXXX", "......oXXXXx", ".....oXXx...", "....oXXx....", "...oXXx.....", "oXXXXx......", "XXXXx.......", ".XXx........", "..Xx........", "............"]],
  heart: ["red", ["............", "..XXX..XXX..", ".XwwXXXXXXX.", ".XwXXXXXXXx.", ".XXXXXXXXXx.", ".XXXXXXXXXx.", "..XXXXXXXx..", "...XXXXXx...", "....XXXx....", ".....Xx.....", "............", "............"]],
  skull: ["bone", ["............", "..XXXXXXXX..", ".oXXXXXXXXx.", ".oXXXXXXXXx.", ".okkXXXXkkx.", ".okkXXXXkkx.", ".oXXXkkXXXx.", ".oXXXXXXXXx.", "..XkXkXkXx..", "..XkXkXkXx..", "............", "............"]],
  pearl: ["emerald", ["............", "....xxxx....", "..xxXXXXxx..", "..xXooXXXx..", ".xXowoXXXXx.", ".xXooXXXXXx.", ".xXXXXXXXXx.", ".xXXXXXXxXx.", "..xXXXXxXx..", "..xxXXXXxx..", "....xxxx....", "............"]],
  eye: ["emerald", ["............", "....xxxx....", "..xxXXXXxx..", "..xXXXXXXx..", ".xXXokkoXXx.", ".xXowkkwoXx.", ".xXowkkwoXx.", ".xXXokkoXXx.", "..xXXXXXXx..", "..xxXXXXxx..", "....xxxx....", "............"]],
  egg: ["bone", ["............", "....oXX.....", "...owXXX....", "..owXXXXX...", "..oXXXXXX...", ".oXXXXXXXx..", ".oXXXXXXXx..", ".oXXXXXXXx..", ".XXXXXXXxx..", "..XXXXXxx...", "...xxxxx....", "............"]],
  bucket: ["iron", ["............", "...ssssss...", "..s......s..", ".ssssssssss.", ".sXXXXXXXXs.", ".gsXXXXXXsg.", "..ssssssss..", "..gsssssg...", "..gssssgg...", "...gsssg....", "...ggggg....", "............"]],
  bottle: ["glass", ["............", "....bbbb....", "....bbbb....", ".....ss.....", ".....ss.....", "...ssssss...", "..swXXXXXs..", "..swXXXXXs..", "..sXXXXXXs..", "..sXXXXXxs..", "...ssssss...", "............"]],
  book: ["red", ["............", "..XXXXXXXX..", ".xXXXXXXXXX.", ".xXyyyyyyXX.", ".xXyXXXXyXX.", ".xXyyyyyyXX.", ".xXXXXXXXXX.", ".xXXXXXXXXX.", ".xcccccccc..", ".xccccccccc.", "..xxxxxxxxx.", "............"]],
  torch: ["gold", ["............", ".....OO.....", "....OyyO....", "....ywwy....", "....OyyO....", ".....bn.....", ".....bn.....", ".....bn.....", ".....bn.....", ".....bn.....", ".....bn.....", "............"]],
  bed: ["red", ["............", "............", "............", "b...........", "b.www.......", "bwwwwXXXXXXX", "bwwwXXXXXXXX", "bxxxxxxxxxxx", "bbbbbbbbbbbb", "b..........b", "b..........b", "............"]],
  cake: ["bone", ["............", "............", ".....rr.....", ".wwwwrrwwww.", ".wrwwwwwwrw.", ".wwwwrwwwww.", ".wbwwbwwbww.", ".bbbbbbbbbb.", ".bbbbbbbbbb.", ".nnnnnnnnnn.", "............", "............"]],
  portal: ["purple", ["DDDDDDDDD...", "DDDDDDDDD...", "DDVvVVvDD...", "DDvVVvVDD...", "DDVVvVVDD...", "DDVvVVvDD...", "DDvVVVVDD...", "DDVVvVvDD...", "DDVvVVVDD...", "DDDDDDDDD...", "DDDDDDDDD...", "............"]],
  cat: ["pumpkin", [".X......X...", ".XX....XX...", ".XXXXXXXX...", ".XkXXXXkX...", ".XXXppXXX...", ".oXwwwwXo...", "..XXXXXX..X.", "..XXXXXXX.X.", "..XxXXxXXXX.", "..XXXXXXXX..", "..ww..ww....", "............"]],
  wolf: ["silver", [".X.....X....", ".XX...XX....", ".XXXXXXX....", ".XkXXXkX....", ".XXwwwXX....", "..XwkwX.....", "...XXXXXXXX.", "...rrrXXXXXX", "...XXXXXXX.x", "...XX...XX..", "...Xx...Xx..", "............"]],
  pig: ["red", ["............", ".p......p...", ".pppppppp...", ".wkppppkw...", ".ppqqqqpp...", ".ppkqqkpp...", ".ppqqqqpppp.", "..ppppppppp.", "..ppppppppp.", "..pp....pp..", "..qq....qq..", "............"]],
  chicken: ["bone", ["............", "..www.......", "..wwww......", "..kwkw......", ".yyyyw......", "..rrww....w.", "..wwwwwwwww.", "..wwsswwwww.", "..wwwsswww..", "...wwwwww...", "....y..y....", "...yy.yy...."]],
  cow: ["wood", ["............", ".s......s...", ".nnnwwnnn...", ".nknwwnkn...", ".nnnwwnnn...", ".npppppps...", "..pkppkpnnn.", "..nnnnwwnnn.", "..nwwnnwnnn.", "..nn....nn..", "..gg....gg..", "............"]],
  sheep: ["snow", ["............", "...wwwwwwww.", "..wwwwwwwwww", ".ccwwwwwwwww", ".kccwwswwwww", ".cccwwwwswww", ".ccwwswwwwww", "...wwwwwwww.", "....cc..cc..", "....cc..cc..", "....gg..gg..", "............"]],
  bee: ["gold", ["............", "....ss.ss...", "...swwswws..", "...sswwss...", "..yykyykyy..", ".ykyykyykyy.", ".yyykyykyyyk", ".ykyykyykyy.", "..yykyykyy..", "...k..k..k..", "............", "............"]],
  rocket: ["red", ["....XX......", "...XXXX.....", "...XXXX.....", "...wwww.....", "...XXXX.....", "...wwww.....", "...XXXX.....", "...xxxx.....", ".....b......", ".....b......", "....OyO.....", "....y.O....."]],
  pineapple: ["gold", ["...G.GG.G...", "....GGGG....", "...GGGGGG...", ".....GG.....", "...yOyyOy...", "..yOyyOyyO..", "..OyyOyyOy..", "..yyOyyOyy..", "..yOyyOyyO..", "...yyOyyO...", "....yyyy....", "............"]],
  pear: ["melon", [".......n....", "......nGG...", ".....nG.....", "....oXXx....", "....oXXx....", "...oXXXXx...", "..owXXXXXx..", "..owXXXXXx..", "..oXXXXXXx..", "..XXXXXXxx..", "...xxxxxx...", "............"]],
};
