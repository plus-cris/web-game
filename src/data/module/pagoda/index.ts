import type {
  BattleElement,
  BattleMove,
  BattlePassive,
  BattleStats,
} from "../../../modules/battle/index.ts"
import type {
  PagodaBossTier,
  PagodaConfig,
  PagodaDaoTitleDefinition,
  PagodaFloorDefinition,
  PagodaItemReward,
  PagodaStage,
} from "../../../modules/pagoda/index.ts"

// 避免 data 层运行时反向导入 Module.ts 造成循环初始化；语义由 validatePagodaConfig 对齐 resolvePagodaBossTier。
const tierOfFloor = (floor: number): PagodaBossTier => {
  if (floor % 100 === 0) return "finale_boss"
  if (floor % 20 === 0) return "major_boss"
  if (floor % 5 === 0) return "mini_boss"
  return "normal"
}

const BASE_STATS: BattleStats = {
  maxHp: 100,
  maxQi: 30,
  physicalAttack: 12,
  magicalAttack: 10,
  physicalDefense: 8,
  magicalDefense: 6,
  physicalPenetration: 0,
  magicalPenetration: 0,
  speed: 100,
  hit: 100,
  evasion: 0,
  critical: 0,
  criticalDamage: 1.5,
  qiRecovery: 3,
  qiRecoveryFlat: 0,
  qiRecoveryEfficiency: 0,
  qiRecoveryPercent: 0,
  shieldPower: 1,
  cultivationSpeed: 0,
  woodBoost: 0,
  fireBoost: 0,
  earthBoost: 0,
  metalBoost: 0,
  waterBoost: 0,
  woodResist: 0,
  fireResist: 0,
  earthResist: 0,
  metalResist: 0,
  waterResist: 0,
}

const ELEMENTS: readonly BattleElement[] = ["金", "木", "水", "火", "土"]

const ELEMENT_BOOST_KEY: Readonly<Record<BattleElement, "metalBoost" | "woodBoost" | "waterBoost" | "fireBoost" | "earthBoost">> = {
  金: "metalBoost",
  木: "woodBoost",
  水: "waterBoost",
  火: "fireBoost",
  土: "earthBoost",
}

const ELEMENT_RESIST_KEY: Readonly<Record<BattleElement, "metalResist" | "woodResist" | "waterResist" | "fireResist" | "earthResist">> = {
  金: "metalResist",
  木: "woodResist",
  水: "waterResist",
  火: "fireResist",
  土: "earthResist",
}

const COUNTER_ELEMENT: Readonly<Record<BattleElement, BattleElement>> = {
  金: "火",
  木: "金",
  水: "土",
  火: "水",
  土: "木",
}

const stats = (overrides: Partial<BattleStats>): BattleStats => ({ ...BASE_STATS, ...overrides })

const strike = (
  id: string,
  name: string,
  element: BattleElement,
  multiplier: number,
  qiCost = 0,
  cooldown = 1,
  damageType: "physical" | "magical" = "physical",
  weight = 4,
): BattleMove => ({
  id,
  name,
  element,
  weight,
  qiCost,
  cooldown,
  charge: 0,
  segments: [{ type: damageType, multiplier }],
  selfEffects: [],
  enemyEffects: [],
})

const combo = (
  id: string,
  name: string,
  element: BattleElement,
  segments: readonly { readonly type: "physical" | "magical"; readonly multiplier: number }[],
  qiCost: number,
  cooldown = 2,
  weight = 3,
): BattleMove => ({
  id,
  name,
  element,
  weight,
  qiCost,
  cooldown,
  charge: 0,
  segments,
  selfEffects: [],
  enemyEffects: [],
})

const charged = (
  id: string,
  name: string,
  element: BattleElement,
  multiplier: number,
  qiCost: number,
  damageType: "physical" | "magical" = "magical",
  interruptChance = 0,
): BattleMove => ({
  id,
  name,
  element,
  weight: 2,
  qiCost,
  cooldown: 3,
  charge: 1,
  segments: [{ type: damageType, multiplier }],
  selfEffects: [],
  enemyEffects: interruptChance > 0 ? [{ type: "interrupt", chance: interruptChance }] : [],
})

const guard = (
  id: string,
  name: string,
  amount: number,
  maxHpRatio: number,
  qiCost = 10,
  healFlat = 0,
  healRatio = 0,
): BattleMove => ({
  id,
  name,
  weight: 2,
  qiCost,
  cooldown: 3,
  charge: 0,
  segments: [],
  selfEffects: [
    {
      type: "shield",
      source: { id, category: "active", amount, maxHpRatio, cooldownActions: 0, cooldownSeasons: 1 },
    },
    ...(healFlat > 0 || healRatio > 0
      ? [{ type: "heal" as const, flat: healFlat, maxHpRatio: healRatio }]
      : []),
  ],
  enemyEffects: [],
})

const roar = (
  id: string,
  name: string,
  stat: "physicalAttack" | "magicalAttack" | "speed" | "evasion",
  value: number,
  qiCost = 12,
  duration = 3,
): BattleMove => ({
  id,
  name,
  weight: 2,
  qiCost,
  cooldown: 3,
  charge: 0,
  segments: [],
  selfEffects: [
    {
      type: "buff",
      buff: {
        id,
        name,
        modifiers: [{ stat, kind: stat === "speed" || stat === "evasion" ? "flat" : "percent", value }],
        duration,
        reapply: "refresh",
        maxStacks: 1,
      },
    },
  ],
  enemyEffects: [],
})

const debuffStrike = (
  id: string,
  name: string,
  element: BattleElement,
  damageType: "physical" | "magical",
  multiplier: number,
  qiCost: number,
  cooldown: number,
  buffId: string,
  buffName: string,
  modifiers: readonly {
    readonly stat: keyof BattleStats
    readonly kind: "flat" | "percent"
    readonly value: number
  }[],
  interruptChance = 0,
): BattleMove => ({
  id,
  name,
  element,
  weight: 3,
  qiCost,
  cooldown,
  charge: 0,
  segments: [{ type: damageType, multiplier }],
  selfEffects: [],
  enemyEffects: [
    ...(interruptChance > 0 ? [{ type: "interrupt" as const, chance: interruptChance }] : []),
    {
      type: "buff",
      chance: 0.85,
      buff: {
        id: buffId,
        name: buffName,
        modifiers,
        duration: 3,
        reapply: "refresh",
        maxStacks: 1,
      },
    },
  ],
})

// ==================== 78 种跨神话与古修原型（48 普通 + 27 首领 + 3 终局） ====================

interface NormalPrototype {
  readonly baseName: string
  readonly element: BattleElement
  readonly weakElement: BattleElement
  readonly bias: "phys" | "mag" | "dual"
  readonly flavor: string
  readonly moveName: string
  readonly secondMove?: "guard" | "strike" | "roar"
}

const NORMAL_PROTOTYPES: readonly NormalPrototype[] = [
  // 原有 24 种古修与五行傀儡原型
  { baseName: "青锋傀儡", element: "金", weakElement: "火", bias: "phys", flavor: "青铜剑傀，招式工整，唯畏火行熔炼。", moveName: "青锋直刺" },
  { baseName: "青藤石偶", element: "木", weakElement: "金", bias: "phys", flavor: "缠绕青藤的守廊石偶，弱金锐斩。", moveName: "藤鞭抽击", secondMove: "guard" },
  { baseName: "寒溪水童", element: "水", weakElement: "土", bias: "mag", flavor: "寒潭化形的水灵童子，善施冰针，惧厚土镇压。", moveName: "寒溪冰针", secondMove: "roar" },
  { baseName: "赤砂火奴", element: "火", weakElement: "水", bias: "mag", flavor: "赤砂熔炉锻造的烈火傀儡，攻势猛烈却极畏玄水。", moveName: "赤砂炎掌", secondMove: "strike" },
  { baseName: "戊土碑傀", element: "土", weakElement: "木", bias: "phys", flavor: "背负石碑的沉重傀儡，物防颇高，独畏青木缠裂。", moveName: "镇碑坠击", secondMove: "guard" },
  { baseName: "庚金剑偶", element: "金", weakElement: "火", bias: "dual", flavor: "以精金残剑拼铸的剑阵傀儡，暴击凌厉，惧火行克制。", moveName: "白芒锐斩", secondMove: "strike" },
  { baseName: "黑羽夜鸦", element: "水", weakElement: "土", bias: "mag", flavor: "塔廊暗影夜鸦，身法迅捷，弱厚土镇压。", moveName: "夜羽寒刃", secondMove: "roar" },
  { baseName: "青竹刀客", element: "木", weakElement: "火", bias: "phys", flavor: "执竹灵长刀的机关刀修，攻势绵密，惧火行克制。", moveName: "拔刀青芒", secondMove: "strike" },
  { baseName: "赤铜炉灵", element: "火", weakElement: "水", bias: "mag", flavor: "炼丹炉器灵化形，擅施灼烧法术，弱玄水。", moveName: "丹火燎原", secondMove: "guard" },
  { baseName: "玄甲鳄将", element: "土", weakElement: "木", bias: "phys", flavor: "披覆玄岩鳞甲的妖将幻影，防御厚重，惧青木。", moveName: "鳄尾崩岩", secondMove: "guard" },
  { baseName: "沧浪蛟卫", element: "水", weakElement: "土", bias: "dual", flavor: "镇守水廊的寒蛟枪兵，回气迅速，弱戊土压制。", moveName: "寒渊水爆", secondMove: "strike" },
  { baseName: "雷纹石狮", element: "金", weakElement: "火", bias: "dual", flavor: "铭刻雷篆的守阶石狮，双防均衡，惧真火熔炼。", moveName: "重爪震岳", secondMove: "strike" },
  { baseName: "幽林藤妖", element: "木", weakElement: "金", bias: "mag", flavor: "古林守门树妖，根须缠脉，弱庚金与烈火。", moveName: "青藤鞭潮", secondMove: "guard" },
  { baseName: "玄铁判官", element: "金", weakElement: "火", bias: "mag", flavor: "执笔判魂的玄铁傀儡，法穿锋锐，惧火行克制。", moveName: "铁笔勾魂", secondMove: "strike" },
  { baseName: "熔岩巨魔", element: "火", weakElement: "水", bias: "dual", flavor: "凝结地心熔火的魁梧魔傀，爆发强悍，畏寒水。", moveName: "地火喷涌", secondMove: "strike" },
  { baseName: "镇渊石尊", element: "土", weakElement: "木", bias: "phys", flavor: "磐石雕琢的古尊石像，防御沉稳，唯惧青木穿根。", moveName: "泰山石压", secondMove: "guard" },
  { baseName: "焚天炎使", element: "火", weakElement: "水", bias: "mag", flavor: "身披真火法袍的焚天侍使，术法爆烈，弱玄水。", moveName: "三昧真火印", secondMove: "roar" },
  { baseName: "玄黄阵主", element: "土", weakElement: "木", bias: "dual", flavor: "执掌地脉符阵的古修残影，物法兼修，惧青木破阵。", moveName: "玄黄震印", secondMove: "guard" },
  { baseName: "青冥树尊", element: "木", weakElement: "金", bias: "mag", flavor: "古木尊者残相，生机沛然，畏庚金斩裂。", moveName: "青冥藤袭", secondMove: "guard" },
  { baseName: "北冥寒将", element: "水", weakElement: "土", bias: "dual", flavor: "统御玄水阴兵的古战将，身法沉稳，弱厚土压制。", moveName: "玄冥重戟", secondMove: "strike" },
  { baseName: "紫霄雷卫", element: "金", weakElement: "火", bias: "mag", flavor: "沐浴紫霄神雷的塔卫，速度惊人，唯惧烈火炼金。", moveName: "神雷截脉", secondMove: "strike" },
  { baseName: "赤莲炎君", element: "火", weakElement: "水", bias: "mag", flavor: "端坐红莲火台的炎君幻影，术法炽烈，畏玄水。", moveName: "红莲爆印", secondMove: "roar" },
  { baseName: "建木灵祖", element: "木", weakElement: "金", bias: "mag", flavor: "支撑穹顶的建木化身，气血厚重，弱庚金。", moveName: "建木崩枝", secondMove: "guard" },
  { baseName: "太虚剑圣傀", element: "金", weakElement: "火", bias: "dual", flavor: "上古剑修遗留的剑傀，锋芒凛冽，独留火弱破绽。", moveName: "太虚断锋", secondMove: "strike" },

  // 新增 24 种跨神话与历史古迹原型（48 × 5 轮演进 = 240 普通层）
  { baseName: "秦陵铜卫", element: "金", weakElement: "火", bias: "phys", flavor: "仙秦地宫遗铸的青铜锐卒，军阵严整，畏真火熔销。", moveName: "玄秦戈刺", secondMove: "guard" },
  { baseName: "三星堆神侍", element: "土", weakElement: "木", bias: "dual", flavor: "古蜀纵目祭坛的神秘侍从，厚土神纹加身，惧青木穿根。", moveName: "纵目石压", secondMove: "guard" },
  { baseName: "鸦天狗剑客", element: "木", weakElement: "金", bias: "phys", flavor: "鞍马山黑翼天狗剑影，疾风凌厉，唯畏庚金折翼。", moveName: "羽风拔刀", secondMove: "roar" },
  { baseName: "妖刀鬼武者", element: "火", weakElement: "水", bias: "phys", flavor: "携怨焰名刀的异邦武士残影，砍杀凶狠，极畏寒水。", moveName: "绯炎鬼斩", secondMove: "strike" },
  { baseName: "瓦尔基里枪姬", element: "金", weakElement: "火", bias: "phys", flavor: "北欧极光映照的英灵女武神投影，锐枪如电，弱烈火。", moveName: "极光枪突", secondMove: "roar" },
  { baseName: "美杜莎幻灵", element: "土", weakElement: "木", bias: "mag", flavor: "蛇发石瞳的希腊古妖残像，凝视石化，畏建木破封。", moveName: "石瞳凝光", secondMove: "guard" },
  { baseName: "镰鼬疾风妖", element: "木", weakElement: "金", bias: "phys", flavor: "东瀛山林旋风化形的鼬妖，爪风迅捷，惧金锐裁裂。", moveName: "旋风双爪", secondMove: "strike" },
  { baseName: "宇治河童卒", element: "水", weakElement: "土", bias: "mag", flavor: "盘踞寒渊古川的甲壳水妖，善施浊流，畏厚土掩埋。", moveName: "寒渊水弹", secondMove: "guard" },
  { baseName: "斯巴达盾卫", element: "金", weakElement: "火", bias: "phys", flavor: "持青铜圆盾的古西邦铁血重步，防势如山，弱熔火。", moveName: "圆盾突刺", secondMove: "guard" },
  { baseName: "荷鲁斯鹰卫", element: "火", weakElement: "水", bias: "dual", flavor: "烈日神眼护佑的赤金鹰首侍卫，日焰炽烈，惧寒涛。", moveName: "灵眼日炎", secondMove: "roar" },
  { baseName: "敦煌飞天傀", element: "木", weakElement: "金", bias: "mag", flavor: "西域壁画剥落的彩带机关灵偶，凌虚飘逸，畏锐金。", moveName: "彩绫缠击", secondMove: "roar" },
  { baseName: "英灵狂战士", element: "火", weakElement: "水", bias: "phys", flavor: "英灵殿熊皮战魂投影，悍不畏死，弱玄水浇灭战血。", moveName: "狂血战斧", secondMove: "strike" },
  { baseName: "轮入火轮鬼", element: "火", weakElement: "水", bias: "mag", flavor: "驾驭燃烧木轮的百鬼怨灵，疾驰焚烧，极畏水幕。", moveName: "炎轮辗压", secondMove: "strike" },
  { baseName: "塞壬魅音灵", element: "水", weakElement: "土", bias: "mag", flavor: "希腊迷雾海岸的惑心海妖影，魔音蚀神，惧戊土镇心。", moveName: "惑心海歌", secondMove: "roar" },
  { baseName: "古蜀铜鸟侍", element: "金", weakElement: "火", bias: "mag", flavor: "神树金鸟衍化的青铜灵禽，金辉锐利，惧真火焚炼。", moveName: "日羽金芒", secondMove: "strike" },
  { baseName: "姑获夜羽妖", element: "水", weakElement: "土", bias: "mag", flavor: "夜雨悲啼的诡异羽妖，冷雾渗骨，弱厚土压境。", moveName: "夜雨寒羽", secondMove: "roar" },
  { baseName: "独眼锻炉傀", element: "土", weakElement: "木", bias: "phys", flavor: "希腊巨神兵遗铸的熔炉巨匠，重锤厚甲，惧灵木生裂。", moveName: "锻炉重锤", secondMove: "guard" },
  { baseName: "幽冥提灯灵", element: "水", weakElement: "土", bias: "mag", flavor: "徘徊黄泉古径的青火灯灵，阴潮蚀体，畏山岳覆压。", moveName: "青火鬼灯", secondMove: "roar" },
  { baseName: "刑天战傀卒", element: "土", weakElement: "木", bias: "phys", flavor: "巫族无首战意的石甲残傀，蛮力惊人，弱青藤羁绊。", moveName: "断首斧劈", secondMove: "strike" },
  { baseName: "白狐晴明侍", element: "木", weakElement: "金", bias: "mag", flavor: "阴阳师式神化形的翠尾妖狐，木符诡变，惧庚金斩符。", moveName: "五芒木符", secondMove: "guard" },
  { baseName: "修罗血刀灵", element: "火", weakElement: "水", bias: "phys", flavor: "血海修罗遗留的凶戾刀灵，攻势暴烈，畏坎水冰封。", moveName: "修罗裂斩", secondMove: "strike" },
  { baseName: "冥犬噬魂卒", element: "水", weakElement: "土", bias: "phys", flavor: "冥河岸畔的三头犬幼裔幻影，寒齿噬脉，畏厚土镇压。", moveName: "幽冥寒噬", secondMove: "strike" },
  { baseName: "提尔魔剑侍", element: "金", weakElement: "火", bias: "dual", flavor: "北欧诅咒魔剑浸染的锐金甲士，杀意凛然，弱烈火。", moveName: "魔锋破阵", secondMove: "strike" },
  { baseName: "雅典娜石雕", element: "土", weakElement: "木", bias: "dual", flavor: "圣盾铭纹的希腊古神庙石卫，固守均衡，惧建木碎石。", moveName: "圣壁枪冲", secondMove: "guard" },
]

interface BossPrototype {
  readonly baseName: string
  readonly element: BattleElement
  readonly weakElement: BattleElement
  readonly passiveName: string
  readonly comboName: string
  readonly heavyName: string
  readonly shieldName: string
}

const BOSS_PROTOTYPES: readonly BossPrototype[] = [
  // 原有 12 种首领原型（保持 F5 / F20 / F40 等既有命名锚点不变）
  { baseName: "翠影灵卫", element: "木", weakElement: "火", passiveName: "荆棘反刺", comboName: "翠影双刺", heavyName: "灵木贯阵", shieldName: "灵木护障" },
  { baseName: "玄冰玉侍", element: "水", weakElement: "土", passiveName: "玄冰蚀脉", comboName: "冰魄连落", heavyName: "寒晶坠岳", shieldName: "寒晶玉幕" },
  { baseName: "离火金猊", element: "火", weakElement: "水", passiveName: "离火灼魂", comboName: "赤金裂爪", heavyName: "金猊焚天", shieldName: "离火护体" },
  { baseName: "白虎金煞傀", element: "金", weakElement: "火", passiveName: "白虎裂芒", comboName: "金煞双劈", heavyName: "金煞破阵", shieldName: "精金护甲" },
  { baseName: "焰翼火鸦王", element: "火", weakElement: "水", passiveName: "炎羽焚灼", comboName: "烈羽连弹", heavyName: "焚空火漩", shieldName: "焰羽炎障" },
  { baseName: "厚土麒麟", element: "土", weakElement: "木", passiveName: "厚土镇脉", comboName: "瑞角裂空", heavyName: "麒麟覆岳", shieldName: "玄黄瑞气" },
  { baseName: "青帝花灵", element: "木", weakElement: "火", passiveName: "百花蚀心", comboName: "万花飞刃", heavyName: "青帝花劫", shieldName: "建木华盖" },
  { baseName: "碧落冰凰", element: "水", weakElement: "土", passiveName: "玄霜刺骨", comboName: "冰凰双翼", heavyName: "九幽冰封", shieldName: "碧落寒幕" },
  { baseName: "太白剑灵", element: "金", weakElement: "火", passiveName: "太白剑意", comboName: "太白三绝剑", heavyName: "庚金斩天", shieldName: "太白剑幕" },
  { baseName: "不动地藏傀", element: "土", weakElement: "木", passiveName: "九幽重压", comboName: "重岳连击", heavyName: "万钧崩地", shieldName: "坤德金身" },
  { baseName: "鲲鹏玄水使", element: "水", weakElement: "土", passiveName: "北冥寒蚀", comboName: "北冥巨浪", heavyName: "沧渊覆海", shieldName: "玄冥天幕" },
  { baseName: "九天朱雀", element: "火", weakElement: "水", passiveName: "朱雀涅槃火", comboName: "南明离火羽", heavyName: "九天焚界", shieldName: "涅槃真焰障" },

  // 新增 15 种跨神话首领原型（共 27 种首领原型 + 48 普通 + 3 终局 = 78 种原型）
  { baseName: "阿修罗战尊", element: "火", weakElement: "水", passiveName: "修罗血怒", comboName: "六臂修罗斩", heavyName: "血海灭世劈", shieldName: "修罗战罡" },
  { baseName: "酒吞鬼王影", element: "火", weakElement: "水", passiveName: "鬼酒灼脉", comboName: "百鬼夜宴爪", heavyName: "大江山崩炎", shieldName: "赤鬼妖障" },
  { baseName: "芬里尔魔狼影", element: "金", weakElement: "火", passiveName: "噬日寒芒", comboName: "霜牙裂空", heavyName: "黄昏噬神咬", shieldName: "魔狼铁毛" },
  { baseName: "八岐祸津影", element: "水", weakElement: "土", passiveName: "八首毒瘴", comboName: "祸津蛇浪", heavyName: "高天原覆潮", shieldName: "八岐邪鳞" },
  { baseName: "轩辕剑灵", element: "金", weakElement: "火", passiveName: "圣道剑威", comboName: "轩辕连剑", heavyName: "人皇镇世斩", shieldName: "圣道龙罡" },
  { baseName: "始皇金人卫", element: "土", weakElement: "木", passiveName: "十二金威", comboName: "镇秦重撞", heavyName: "咸阳覆岳锤", shieldName: "始皇玄甲" },
  { baseName: "玉藻狐仙影", element: "木", weakElement: "金", passiveName: "杀生狐瘴", comboName: "九尾乱花", heavyName: "金毛倾国劫", shieldName: "白面狐幕" },
  { baseName: "相柳毒渊影", element: "水", weakElement: "土", passiveName: "九首蚀骨", comboName: "毒渊连吐", heavyName: "沼泽灭生潮", shieldName: "相柳毒障" },
  { baseName: "烛九阴灵影", element: "木", weakElement: "金", passiveName: "瞑目时蚀", comboName: "晦明双曜", heavyName: "钟山永昼劫", shieldName: "岁阴神幕" },
  { baseName: "罗睺魔相", element: "火", weakElement: "水", passiveName: "噬道魔炎", comboName: "诛仙魔枪", heavyName: "灭法魔劫", shieldName: "无相魔障" },
  { baseName: "波塞冬潮影", element: "水", weakElement: "土", passiveName: "海皇怒涛", comboName: "三叉裂澜", heavyName: "深海天倾", shieldName: "海神蔚蓝壁" },
  { baseName: "托尔雷霆影", element: "金", weakElement: "火", passiveName: "妙尔雷罚", comboName: "狂雷双槌", heavyName: "阿斯加德落雷", shieldName: "雷神铁护" },
  { baseName: "耶梦加得鳞影", element: "土", weakElement: "木", passiveName: "尘世绞压", comboName: "巨蟒尾击", heavyName: "环海崩陆", shieldName: "尘世重鳞" },
  { baseName: "尼德霍格龙影", element: "火", weakElement: "水", passiveName: "黑龙蚀根", comboName: "灭世龙息", heavyName: "世界树坠焰", shieldName: "黑曜龙甲" },
  { baseName: "克洛诺斯神骸", element: "土", weakElement: "木", passiveName: "泰坦沉压", comboName: "镰斩星渊", heavyName: "创世泰坦陨", shieldName: "时渊岩壁" },
]

export const PAGODA_NORMAL_PROTOTYPE_COUNT = NORMAL_PROTOTYPES.length
export const PAGODA_BOSS_PROTOTYPE_COUNT = BOSS_PROTOTYPES.length
export const PAGODA_FINALE_PROTOTYPE_COUNT = 3
export const PAGODA_TOTAL_PROTOTYPE_COUNT =
  PAGODA_NORMAL_PROTOTYPE_COUNT + PAGODA_BOSS_PROTOTYPE_COUNT + PAGODA_FINALE_PROTOTYPE_COUNT

const NORMAL_CYCLE_PREFIXES = ["", "玄纹", "紫微", "太古", "鸿蒙"] as const
const MINI_BOSS_PREFIXES = ["守关", "镇廊"] as const

// 12 名大首领映射（每 20 层，跳过 100/200/300；F20/F40 保持兼容，F60..F280 升级为跨神话巨擘）
const MAJOR_BOSS_CONFIGS: Readonly<Record<number, {
  readonly protoIndex: number
  readonly guardianName: string
  readonly mechanicIndex: 0 | 1 | 2 | 3 | 4 | 5
  readonly unlockBeastId?: string
}>> = {
  20: { protoIndex: 0, guardianName: "玄甲翠影统领", mechanicIndex: 0 },
  40: { protoIndex: 2, guardianName: "离火金猊真影", mechanicIndex: 1, unlockBeastId: "离火金猊" },
  60: { protoIndex: 17, guardianName: "始皇金人巨卫", mechanicIndex: 2 },
  80: { protoIndex: 18, guardianName: "玉藻狐仙法相", mechanicIndex: 3 },
  120: { protoIndex: 12, guardianName: "阿修罗战尊影", mechanicIndex: 4 },
  140: { protoIndex: 19, guardianName: "相柳毒渊巨蛟", mechanicIndex: 5 },
  160: { protoIndex: 24, guardianName: "耶梦加得巨蟒影", mechanicIndex: 0 },
  180: { protoIndex: 22, guardianName: "波塞冬海皇投影", mechanicIndex: 1 },
  220: { protoIndex: 14, guardianName: "芬里尔噬日狼影", mechanicIndex: 2 },
  240: { protoIndex: 15, guardianName: "八岐祸津神影", mechanicIndex: 3 },
  260: { protoIndex: 20, guardianName: "烛九阴时空残影", mechanicIndex: 4 },
  280: { protoIndex: 16, guardianName: "轩辕人皇剑灵影", mechanicIndex: 5 },
}

const MAJOR_MECHANIC_META: readonly {
  readonly title: string
  readonly hint: string
}[] = [
  {
    title: "玄甲铁壁·蓄力震岳",
    hint: "高物防且每 3 次行动展开玄甲重盾并蓄力重击；建议切换法术/异质兵器、叠加双穿词条并携打断武技破除蓄力。",
  },
  {
    title: "焚脉领域·蚀抗灼魂",
    hint: "领域持续伤害随你的对应属抗动态缩放，且招式削减属抗；建议穿戴高对应属抗防具/心法抵御领域，再用弱点属强爆发反击。",
  },
  {
    title: "幻影疾风·连锋掠影",
    hint: "超高闪避并每 3 次行动增益闪避与速度，辅以多段快攻；建议堆叠命中词条（枪/印/鹰隼后缀）与稳固防御。",
  },
  {
    title: "破罡噬盾·无盾惩戒",
    hint: "当你无护盾时被动领域伤害激增至 1.85 倍；建议穿戴护盾防具、激活护山大阵/灵兽护盾与护盾武技并堆叠护盾强度。",
  },
  {
    title: "生生不息·叠锋狂暴",
    hint: "兼备回血护障与每 3 次行动永久叠层增攻软狂暴；建议利用弱点属强、高暴击高暴伤与双穿构筑速战速决。",
  },
  {
    title: "镇魂截脉·滞气封锋",
    hint: "高频打断蓄力并施加回气效率与速度削弱；建议改用低耗瞬发武技、堆叠回气词条与先手速度稳住输出节奏。",
  },
]

// 3 名百层终局首领配置（F100 筑基绝巅 / F200 金丹绝巅 / F300 元婴绝巅）
const FINALE_BOSS_CONFIGS: Readonly<Record<number, {
  readonly protoIndex: number
  readonly guardianName: string
  readonly stageLabel: string
  readonly mechanicTitle: string
  readonly tacticalHint: string
  readonly unlockBeastId: string
  readonly domainName: string
  readonly domainBaseDamage: number
  readonly unshieldedMultiplier: number
  readonly enrageName: string
  readonly enrageAtkPct: number
  readonly enrageCritOrCd: { readonly stat: "critical" | "criticalDamage"; readonly value: number }
  readonly awakenName: string
  readonly awakenHpRatio: number
  readonly awakenHealRatio: number
  readonly awakenShieldRatio: number
  readonly resistBase: number
  readonly weakResist: number
}>> = {
  100: {
    protoIndex: 5,
    guardianName: "镇岳麒麟神影",
    stageLabel: "筑基百层绝巅",
    mechanicTitle: "玄黄镇界·叠岳涅槃",
    tacticalHint: "逆鳞弱点【木】；非弱点四系高抗。建议以木属性心法/异质兵器配合木属强、法穿与土抗抵御领域伤，常备护盾防 1.65 倍破罡重压，并在半血二阶段觉醒前压低血线。",
    unlockBeastId: "厚土麒麟",
    domainName: "厚土镇界域",
    domainBaseDamage: 42,
    unshieldedMultiplier: 1.65,
    enrageName: "地脉叠势",
    enrageAtkPct: 0.1,
    enrageCritOrCd: { stat: "critical", value: 12 },
    awakenName: "玄黄觉醒",
    awakenHpRatio: 0.5,
    awakenHealRatio: 0.18,
    awakenShieldRatio: 0.18,
    resistBase: 92,
    weakResist: -58,
  },
  200: {
    protoIndex: 8,
    guardianName: "太白剑灵真君",
    stageLabel: "金丹二百层绝巅",
    mechanicTitle: "太白剑域·庚金劫变",
    tacticalHint: "逆鳞弱点【火】；非弱点四系极高抗性且闪避凌厉。建议主修火属性异质/火法并堆叠火属强、法穿、命中与金抗，佩护盾防具化解破罡剑气，强破半血剑心觉醒。",
    unlockBeastId: "太白剑灵",
    domainName: "太白剑意域",
    domainBaseDamage: 120,
    unshieldedMultiplier: 1.75,
    enrageName: "锋芒渐盛",
    enrageAtkPct: 0.11,
    enrageCritOrCd: { stat: "critical", value: 16 },
    awakenName: "剑心觉醒",
    awakenHpRatio: 0.5,
    awakenHealRatio: 0.2,
    awakenShieldRatio: 0.2,
    resistBase: 118,
    weakResist: -60,
  },
  300: {
    protoIndex: 11,
    guardianName: "九天朱雀道尊",
    stageLabel: "元婴三百层绝巅",
    mechanicTitle: "南明焚界·浴火涅槃",
    tacticalHint: "逆鳞弱点【水】；非弱点四系近乎免疫且携 1.85 倍无盾灼域。建议极致堆叠水属强、法穿/双穿、火抗与命中，常驻护盾与回气续航强破 45% 血线「浴火涅槃」二阶段。",
    unlockBeastId: "九天朱雀",
    domainName: "南明焚界域",
    domainBaseDamage: 260,
    unshieldedMultiplier: 1.85,
    enrageName: "焚天狂炎",
    enrageAtkPct: 0.12,
    enrageCritOrCd: { stat: "criticalDamage", value: 0.08 },
    awakenName: "浴火涅槃",
    awakenHpRatio: 0.45,
    awakenHealRatio: 0.22,
    awakenShieldRatio: 0.22,
    resistBase: 138,
    weakResist: -62,
  },
}

// ==================== 线性平台式数值发生器（60 段 × 5 层） ====================

interface RealmBand {
  readonly stage: PagodaStage
  readonly kStart: number
  readonly kEnd: number
  readonly startHp: number
  readonly hpStepStart: number
  readonly hpStepEnd: number
  readonly startAtk: number
  readonly atkStepStart: number
  readonly atkStepEnd: number
  readonly startDef: number
  readonly defStepStart: number
  readonly defStepEnd: number
  readonly startQi: number
  readonly qiStep: number
  readonly startSpd: number
  readonly spdStep: number
  readonly startHit: number
  readonly hitStep: number
  readonly startEva: number
  readonly evaStep: number
  readonly startCrit: number
  readonly critStep: number
  readonly startCd: number
  readonly cdStep: number
  readonly startQrec: number
  readonly qrecStep: number
  readonly startPen: number
  readonly penStep: number
  readonly startBoost: number
  readonly boostStep: number
  readonly baseStones: number
  readonly endStones: number
  readonly baseExp: number
  readonly endExp: number
}

const REALM_BANDS: readonly RealmBand[] = [
  {
    // 炼气境：F1..F40 (k = 0..7, 8 段)，F40 为大首领「离火金猊真影」
    stage: "炼气", kStart: 0, kEnd: 7,
    startHp: 110, hpStepStart: 8, hpStepEnd: 11,
    startAtk: 16, atkStepStart: 1, atkStepEnd: 2,
    startDef: 10, defStepStart: 1, defStepEnd: 1,
    startQi: 40, qiStep: 20,
    startSpd: 94, spdStep: 2,
    startHit: 96, hitStep: 2.5,
    startEva: 0, evaStep: 1.5,
    startCrit: 0, critStep: 2.2,
    startCd: 1.5, cdStep: 0.008,
    startQrec: 4, qrecStep: 1.3,
    startPen: 0, penStep: 0.8,
    startBoost: 10, boostStep: 3.5,
    baseStones: 24, endStones: 68,
    baseExp: 20, endExp: 64,
  },
  {
    // 筑基境：F41..F100 (k = 8..19, 12 段)，F100 为百层终局首领「镇岳麒麟神影」
    stage: "筑基", kStart: 8, kEnd: 19,
    startHp: 550, hpStepStart: 22, hpStepEnd: 32,
    startAtk: 76, atkStepStart: 3, atkStepEnd: 4,
    startDef: 48, defStepStart: 3, defStepEnd: 4,
    startQi: 240, qiStep: 48,
    startSpd: 110, spdStep: 1.1,
    startHit: 114, hitStep: 2.5,
    startEva: 12, evaStep: 1.5,
    startCrit: 14, critStep: 2.2,
    startCd: 1.55, cdStep: 0.01,
    startQrec: 16, qrecStep: 2.4,
    startPen: 6, penStep: 2.2,
    startBoost: 34, boostStep: 3,
    baseStones: 78, endStones: 185,
    baseExp: 80, endExp: 225,
  },
  {
    // 金丹境：F101..F200 (k = 20..39, 20 段)，F200 为百层终局首领「太白剑灵真君」
    stage: "金丹", kStart: 20, kEnd: 39,
    startHp: 2800, hpStepStart: 50, hpStepEnd: 96,
    startAtk: 360, atkStepStart: 6, atkStepEnd: 10,
    startDef: 280, defStepStart: 4, defStepEnd: 6,
    startQi: 950, qiStep: 95,
    startSpd: 126, spdStep: 1.6,
    startHit: 146, hitStep: 2.6,
    startEva: 30, evaStep: 2.2,
    startCrit: 40, critStep: 3.1,
    startCd: 1.62, cdStep: 0.012,
    startQrec: 48, qrecStep: 3.4,
    startPen: 28, penStep: 3.8,
    startBoost: 68, boostStep: 2.2,
    baseStones: 205, endStones: 430,
    baseExp: 255, endExp: 680,
  },
  {
    // 元婴境：F201..F300 (k = 40..59, 20 段)，F300 为百层终局首领「九天朱雀道尊」
    stage: "元婴", kStart: 40, kEnd: 59,
    startHp: 11200, hpStepStart: 185, hpStepEnd: 318,
    startAtk: 1380, atkStepStart: 16, atkStepEnd: 26,
    startDef: 960, defStepStart: 10, defStepEnd: 15,
    startQi: 3400, qiStep: 240,
    startSpd: 158, spdStep: 1.8,
    startHit: 196, hitStep: 3.6,
    startEva: 72, evaStep: 3.4,
    startCrit: 96, critStep: 4.6,
    startCd: 1.78, cdStep: 0.014,
    startQrec: 128, qrecStep: 6.2,
    startPen: 85, penStep: 6.8,
    startBoost: 108, boostStep: 2.4,
    baseStones: 470, endStones: 980,
    baseExp: 760, endExp: 2150,
  },
]

interface SegmentCurve {
  readonly k: number
  readonly band: RealmBand
  readonly localIndex: number
  readonly hpStart: number
  readonly hpStep: number
  readonly atkStart: number
  readonly atkStep: number
  readonly defStart: number
  readonly defStep: number
}

function buildSegmentCurves(): readonly SegmentCurve[] {
  const curves: SegmentCurve[] = []
  for (const band of REALM_BANDS) {
    const count = band.kEnd - band.kStart + 1
    let hpStart = band.startHp
    let atkStart = band.startAtk
    let defStart = band.startDef
    for (let k = band.kStart; k <= band.kEnd; k++) {
      const localIndex = k - band.kStart
      const t = count <= 1 ? 0 : localIndex / (count - 1)
      const hpStep = Math.round(band.hpStepStart + (band.hpStepEnd - band.hpStepStart) * t)
      const atkStep = Math.round(band.atkStepStart + (band.atkStepEnd - band.atkStepStart) * t)
      const defStep = Math.round(band.defStepStart + (band.defStepEnd - band.defStepStart) * t)
      curves.push({ k, band, localIndex, hpStart, hpStep, atkStart, atkStep, defStart, defStep })

      const bossFloor = (k + 1) * 5
      const bossTier = tierOfFloor(bossFloor)
      // 跨小首领平台跃升 1.8 * Δ，跨大首领平台跃升 2.8 * Δ（向下取整避免小步段越过首领尖峰）
      const gapMult = bossTier === "mini_boss" ? 1.8 : 2.8
      hpStart = hpStart + 3 * hpStep + Math.floor(hpStep * gapMult)
      atkStart = atkStart + 3 * atkStep + Math.floor(atkStep * gapMult)
      defStart = defStart + 3 * defStep + Math.floor(defStep * gapMult)
    }
  }
  return curves
}

const SEGMENT_CURVES = buildSegmentCurves()

const BOSS_SPIKE: Readonly<Record<PagodaBossTier, { readonly hp: number; readonly atk: number; readonly def: number }>> = {
  normal: { hp: 1, atk: 1, def: 1 },
  mini_boss: { hp: 1.18, atk: 1.12, def: 1.1 },
  major_boss: { hp: 1.48, atk: 1.26, def: 1.22 },
  finale_boss: { hp: 1.95, atk: 1.45, def: 1.34 },
}

function stageLabelFor(floor: number, band: RealmBand, bossTier: PagodaBossTier): string {
  const finale = FINALE_BOSS_CONFIGS[floor]
  if (finale) return finale.stageLabel
  const localFloor = floor - band.kStart * 5
  const totalInStage = (band.kEnd - band.kStart + 1) * 5
  const phase = localFloor <= totalInStage * 0.25
    ? "初期"
    : localFloor <= totalInStage * 0.55
      ? "中期"
      : localFloor <= totalInStage * 0.85
        ? "后期"
        : "大圆满"
  if (bossTier === "major_boss") {
    return `${band.stage}${phase}·大首领`
  }
  if (bossTier === "mini_boss") {
    return `${band.stage}${phase}·小首领`
  }
  return `${band.stage}${phase}·${floor}重`
}

function buildResistMap(
  element: BattleElement,
  weakElement: BattleElement,
  mainResist: number,
  otherResist: number,
  weakResist: number,
): Partial<BattleStats> {
  const out: Partial<BattleStats> = {}
  for (const el of ELEMENTS) {
    const key = ELEMENT_RESIST_KEY[el]
    if (el === weakElement) out[key] = weakResist
    else if (el === element) out[key] = mainResist
    else out[key] = otherResist
  }
  return out
}

function buildNormalMoves(floor: number, proto: NormalPrototype, maxHp: number, maxQi: number): readonly BattleMove[] {
  const q1 = Math.max(0, Math.round(maxQi * 0.08))
  const q2 = Math.max(4, Math.round(maxQi * 0.14))
  const dmgType = proto.bias === "mag" ? "magical" : "physical"
  const m1 = strike(`塔技·${floor}·${proto.moveName}`, proto.moveName, proto.element, 1.18, floor === 1 ? 0 : q1, 1, dmgType, 4)
  if (!proto.secondMove) return [m1]
  if (proto.secondMove === "guard") {
    return [m1, guard(`塔技·${floor}·石甲护身`, "石甲护身", Math.max(18, Math.round(maxHp * 0.1)), 0.06, q2)]
  }
  if (proto.secondMove === "roar") {
    return [m1, roar(`塔技·${floor}·聚气蓄势`, "聚气蓄势", proto.bias === "mag" ? "magicalAttack" : "physicalAttack", 0.12, q2)]
  }
  return [m1, strike(`塔技·${floor}·沉锋重击`, "沉锋重击", proto.element, 1.32, q2, 2, proto.bias === "dual" ? (dmgType === "physical" ? "magical" : "physical") : dmgType, 2)]
}

// 大首领与百层终局首领首通奖池升级：全面发放 170 底材表中的历史名器与跨神话追梦神兵！
const MAJOR_BOSS_ITEMS: Readonly<Record<number, readonly PagodaItemReward[]>> = {
  20: [{ itemId: "鱼肠勇绝剑", amount: 1 }, { itemId: "藤牌羽林皮甲", amount: 1 }, { itemId: "筑基培元丹", amount: 1 }],
  40: [{ itemId: "不知火·筑紫幽炎", amount: 1 }, { itemId: "随侯夜明龙珠佩", amount: 1 }, { itemId: "筑基培元丹", amount: 1 }, { itemId: "归元灵丹", amount: 1 }],
  60: [{ itemId: "干将莫邪阴阳剑", amount: 1 }, { itemId: "秦陵玄甲将军重铠", amount: 1 }, { itemId: "筑基妖丹", amount: 2 }],
  80: [{ itemId: "童子切安纲鬼斩", amount: 1 }, { itemId: "三星堆太阳神鸟金饰", amount: 1 }, { itemId: "紫金凝道丹", amount: 1 }],
  120: [{ itemId: "鸣鸿噬日神刀", amount: 1 }, { itemId: "尼伯龙根龙血战衣", amount: 1 }, { itemId: "紫霄金丹", amount: 1 }],
  140: [{ itemId: "妖刀村正·千鹤血刃", amount: 1 }, { itemId: "八岐退魔真鳞宝铠", amount: 1 }, { itemId: "龙虎锻体丹", amount: 1 }],
  160: [{ itemId: "耶梦加得尘世蛇脊鞭", amount: 1 }, { itemId: "瓦尔基里极光战裙", amount: 1 }, { itemId: "化婴天元丹", amount: 1 }],
  180: [{ itemId: "波塞冬三叉海皇神髓", amount: 1 }, { itemId: "八咫镜·天照神照佩", amount: 1 }, { itemId: "化婴天元丹", amount: 1 }],
  220: [{ itemId: "提尔锋·必灭魔刃", amount: 1 }, { itemId: "阿喀琉斯不灭锻神铠", amount: 1 }, { itemId: "九转还魂丹", amount: 1 }],
  240: [{ itemId: "天照高天原织神羽衣", amount: 1 }, { itemId: "八尺琼勾玉·神魂坠", amount: 1 }, { itemId: "太初悟道仙丹", amount: 1 }],
  260: [{ itemId: "罗睺魔祖噬道枪", amount: 1 }, { itemId: "梅林星界贤者法袍", amount: 1 }, { itemId: "太初悟道仙丹", amount: 1 }],
  280: [{ itemId: "轩辕夏禹人皇剑", amount: 1 }, { itemId: "伏羲先天八卦道袍", amount: 1 }, { itemId: "太初悟道仙丹", amount: 1 }],
}

function rewardItemsFor(
  floor: number,
  stage: PagodaStage,
  bossTier: PagodaBossTier,
): readonly PagodaItemReward[] {
  if (bossTier === "finale_boss") {
    if (floor === 100) {
      return [
        { itemId: "传国和氏玉玺印", amount: 1 },
        { itemId: "河图洛书周天星盘", amount: 1 },
        { itemId: "源氏八龙锁子铠", amount: 1 },
        { itemId: "紫金凝道丹", amount: 2 },
      ]
    }
    if (floor === 200) {
      return [
        { itemId: "天丛云剑·草薙神锋", amount: 1 },
        { itemId: "朗基努斯·弑神圣枪", amount: 1 },
        { itemId: "玄武真灵镇海冥甲", amount: 1 },
        { itemId: "化婴天元丹", amount: 2 },
      ]
    }
    return [
      { itemId: "盘古开天破界刃", amount: 1 },
      { itemId: "东皇太一混沌钟印", amount: 1 },
      { itemId: "埃癸斯·雅典娜叹息神盾甲", amount: 1 },
      { itemId: "圣杯·阿瓦隆永生佩", amount: 1 },
      { itemId: "太初悟道仙丹", amount: 2 },
    ]
  }

  if (bossTier === "major_boss") {
    return MAJOR_BOSS_ITEMS[floor]!
  }

  if (bossTier === "mini_boss") {
    const miniByStage: Readonly<Record<PagodaStage, readonly PagodaItemReward[]>> = {
      炼气: [{ itemId: "聚灵丹", amount: 1 }, { itemId: "回春露", amount: 1 }, { itemId: "青钢灵剑", amount: 1 }],
      筑基: [{ itemId: "归元灵丹", amount: 1 }, { itemId: "冰心辟魔丹", amount: 1 }],
      金丹: [{ itemId: "九转回生丹", amount: 1 }, { itemId: "紫霄金丹", amount: 1 }],
      元婴: [{ itemId: "九转还魂丹", amount: 1 }, { itemId: "太虚造化丹", amount: 1 }],
    }
    return miniByStage[stage]
  }

  const normalPoolByStage: Readonly<Record<PagodaStage, readonly string[]>> = {
    炼气: ["回春散", "妖兽皮毛", "下品妖核", "青木灵藤", "赤铜砂"],
    筑基: ["百年灵芝", "筑基妖丹", "地火炎晶", "幽冥寒铁"],
    金丹: ["千年雪莲", "金丹妖髓", "庚金剑魄", "万年息壤"],
    元婴: ["万年龙血草", "元婴妖魄", "九天星砂", "建木神芯"],
  }
  const pool = normalPoolByStage[stage]
  return [{ itemId: pool[(floor - 1) % pool.length]!, amount: 1 }]
}

function buildRewards(
  floor: number,
  band: RealmBand,
  bossTier: PagodaBossTier,
): {
  readonly stones: number
  readonly exp: number
  readonly currencies: Readonly<Record<string, number>>
  readonly items: readonly PagodaItemReward[]
  readonly unlockBeastId?: string
  readonly sweepStones: number
  readonly sweepExp: number
  readonly sweepCurrencies: Readonly<Record<string, number>>
} {
  const localProgress = (floor - 1 - band.kStart * 5) / ((band.kEnd - band.kStart + 1) * 5 - 1)
  const baseStones = Math.round(band.baseStones + (band.endStones - band.baseStones) * localProgress)
  const baseExp = Math.round(band.baseExp + (band.endExp - band.baseExp) * localProgress)
  const tierFactor =
    bossTier === "finale_boss"
      ? 15
      : bossTier === "major_boss"
        ? 5.5
        : bossTier === "mini_boss"
          ? 2.4
          : 1
  const stageIndex = band.stage === "炼气" ? 1 : band.stage === "筑基" ? 2 : band.stage === "金丹" ? 3 : 4

  let currencies: Record<string, number>
  if (bossTier === "finale_boss") {
    const scale = floor === 100 ? 1 : floor === 200 ? 2 : 3.5
    currencies = {
      点灵石: Math.round(30 * scale),
      天工玉: Math.round(14 * scale),
      洗练砂: Math.round(24 * scale),
      崇高灵粹: Math.round(4 * scale),
      锁词符: Math.round(4 * scale),
      淬灵晶: Math.round(10 * scale),
    }
  } else if (bossTier === "major_boss") {
    currencies = {
      点灵石: 4 + stageIndex * 3,
      天工玉: 2 + stageIndex * 2,
      洗练砂: 4 + stageIndex * 2,
      崇高灵粹: stageIndex >= 2 ? stageIndex - 1 : 1,
      锁词符: stageIndex >= 3 ? 2 : 1,
      淬灵晶: 1 + stageIndex * 2,
    }
  } else if (bossTier === "mini_boss") {
    currencies = {
      点灵石: 2 + stageIndex,
      洗练砂: 2 + stageIndex,
      天工玉: stageIndex >= 2 ? stageIndex : 1,
      ...(stageIndex >= 2 ? { 淬灵晶: stageIndex - 1 } : {}),
    }
  } else {
    currencies = {
      点灵石: stageIndex >= 3 ? 2 : 1,
      ...(floor % 2 === 0 ? { 洗练砂: stageIndex >= 3 ? 2 : 1 } : {}),
    }
  }

  const unlockBeastId =
    floor === 40
      ? "离火金猊"
      : floor === 100
        ? "厚土麒麟"
        : floor === 200
          ? "太白剑灵"
          : floor === 300
            ? "九天朱雀"
            : undefined

  // 单层扫荡收益保持克制（4 季冷却，1..300 层合计丰厚但不破坏主经济）
  const sweepBaseStones = Math.round(2 + (floor / 300) * 34)
  const sweepBaseExp = Math.round(2 + (floor / 300) * 44)
  const sweepMult =
    bossTier === "finale_boss"
      ? 4
      : bossTier === "major_boss"
        ? 2.2
        : bossTier === "mini_boss"
          ? 1.4
          : 1
  const sweepCurrencies: Record<string, number> =
    bossTier === "finale_boss"
      ? { 点灵石: 4 + stageIndex, 天工玉: 2 + stageIndex, 洗练砂: 4, 淬灵晶: 2 }
      : bossTier === "major_boss"
        ? { 点灵石: 2, 天工玉: 1, 洗练砂: 1 }
        : bossTier === "mini_boss"
          ? { 洗练砂: 1 }
          : floor % 20 === 1
            ? { 点灵石: 1 }
            : {}

  return {
    stones: Math.round(baseStones * tierFactor),
    exp: Math.round(baseExp * tierFactor),
    currencies,
    items: rewardItemsFor(floor, band.stage, bossTier),
    ...(unlockBeastId ? { unlockBeastId } : {}),
    sweepStones: Math.round(sweepBaseStones * sweepMult),
    sweepExp: Math.round(sweepBaseExp * sweepMult),
    sweepCurrencies,
  }
}

function buildFloor(floor: number): PagodaFloorDefinition {
  const k = Math.floor((floor - 1) / 5)
  const pos = ((floor - 1) % 5) + 1
  const seg = SEGMENT_CURVES[k]!
  const band = seg.band
  const bossTier = tierOfFloor(floor)
  const spike = BOSS_SPIKE[bossTier]

  const baseHp = seg.hpStart + (pos - 1) * seg.hpStep
  const baseAtk = seg.atkStart + (pos - 1) * seg.atkStep
  const baseDef = seg.defStart + (pos - 1) * seg.defStep

  const hp = Math.round(baseHp * spike.hp)
  const atk = Math.round(baseAtk * spike.atk)
  const def = Math.round(baseDef * spike.def)

  const maxQi = Math.round(band.startQi + seg.localIndex * band.qiStep + (bossTier === "finale_boss" ? band.qiStep * 2 : bossTier === "major_boss" ? band.qiStep : 0))
  const spd = Math.round(band.startSpd + seg.localIndex * band.spdStep + (bossTier === "finale_boss" ? 10 : bossTier === "major_boss" ? 6 : 0))
  const hit = Math.round(band.startHit + seg.localIndex * band.hitStep + (bossTier === "finale_boss" ? 28 : bossTier === "major_boss" ? 14 : 0))
  const eva = Math.round(band.startEva + seg.localIndex * band.evaStep + (bossTier === "finale_boss" ? 26 : bossTier === "major_boss" ? 12 : 0))
  const crit = Math.round(band.startCrit + seg.localIndex * band.critStep + (bossTier === "finale_boss" ? 36 : bossTier === "major_boss" ? 18 : 0))
  const critDamage = Number((band.startCd + seg.localIndex * band.cdStep + (bossTier === "finale_boss" ? 0.16 : bossTier === "major_boss" ? 0.08 : 0)).toFixed(2))
  const qrec = Math.round(band.startQrec + seg.localIndex * band.qrecStep + (bossTier === "finale_boss" ? band.qrecStep * 3 : bossTier === "major_boss" ? band.qrecStep : 0))
  const pen = Math.round(band.startPen + seg.localIndex * band.penStep + (bossTier === "finale_boss" ? band.penStep * 5 : bossTier === "major_boss" ? band.penStep * 2 : 0))
  const boost = Math.round(band.startBoost + seg.localIndex * band.boostStep + (bossTier === "finale_boss" ? 26 : bossTier === "major_boss" ? 14 : 0))

  const stageLabel = stageLabelFor(floor, band, bossTier)
  const rewards = buildRewards(floor, band, bossTier)

  // —— 1. 普通守卫层（240 层：48 原型 × 5 轮演化，严格线性递增、无被动） ——
  if (bossTier === "normal") {
    const normalIndex = k * 4 + (pos - 1)
    const proto = NORMAL_PROTOTYPES[normalIndex % NORMAL_PROTOTYPES.length]!
    const cycle = Math.floor(normalIndex / NORMAL_PROTOTYPES.length)
    const guardianName = cycle === 0 ? proto.baseName : `${NORMAL_CYCLE_PREFIXES[cycle]!}${proto.baseName}`
    const guardianId = `塔守·${String(floor).padStart(2, "0")}·${guardianName}`
    const weakResist = -(20 + Math.min(30, cycle * 6))
    const mainResist = 14 + cycle * 12
    const otherResist = Math.max(0, 2 + cycle * 4)

    const physicalAttack = proto.bias === "mag" ? Math.round(atk * 0.86) : atk
    const magicalAttack = proto.bias === "phys" ? Math.round(atk * 0.86) : atk
    const physicalDefense = proto.bias === "mag" ? Math.round(def * 0.92) : def
    const magicalDefense = proto.bias === "phys" ? Math.round(def * 0.92) : def

    const fighterStats = stats({
      maxHp: hp,
      maxQi,
      physicalAttack,
      magicalAttack,
      physicalDefense,
      magicalDefense,
      physicalPenetration: Math.round(pen * 0.6),
      magicalPenetration: Math.round(pen * 0.6),
      speed: spd,
      hit,
      evasion: eva,
      critical: crit,
      criticalDamage: critDamage,
      qiRecovery: qrec,
      [ELEMENT_BOOST_KEY[proto.element]]: boost,
      ...buildResistMap(proto.element, proto.weakElement, mainResist, otherResist, weakResist),
    })

    return {
      floor,
      stage: band.stage,
      stageLabel,
      bossTier,
      isBoss: false,
      guardianId,
      guardianName,
      description: cycle === 0
        ? proto.flavor
        : `第 ${cycle + 1} 阶演化守卫，${proto.flavor}`,
      firstClearRewards: {
        stones: rewards.stones,
        exp: rewards.exp,
        currencies: rewards.currencies,
        items: rewards.items,
      },
      sweepYield: {
        stones: rewards.sweepStones,
        exp: rewards.sweepExp,
        currencies: rewards.sweepCurrencies,
      },
      guardian: {
        id: guardianId,
        name: guardianName,
        element: proto.element,
        stats: fighterStats,
        hp: fighterStats.maxHp,
        qi: Math.floor(fighterStats.maxQi * 0.6),
        moves: buildNormalMoves(floor, proto, hp, maxQi),
      },
    }
  }

  // —— 2. 小首领层（45 层：27 首领原型轮换，1 项 on_opponent_action 固定属伤 + 3 招） ——
  if (bossTier === "mini_boss") {
    const miniIndex = k - Math.floor(k / 4)
    const proto = BOSS_PROTOTYPES[miniIndex % BOSS_PROTOTYPES.length]!
    const round = Math.floor(miniIndex / BOSS_PROTOTYPES.length)
    const guardianName = `${MINI_BOSS_PREFIXES[round % MINI_BOSS_PREFIXES.length]!}${proto.baseName}`
    const guardianId = `塔守·${String(floor).padStart(2, "0")}·${guardianName}`
    const weakResist = -(32 + round * 8)
    const mainResist = 30 + round * 16
    const otherResist = 14 + round * 10
    const passiveDamage = Math.max(4, Math.round(atk * 0.14))

    const fighterStats = stats({
      maxHp: hp,
      maxQi,
      physicalAttack: atk,
      magicalAttack: atk,
      physicalDefense: def,
      magicalDefense: def,
      physicalPenetration: Math.round(pen * 0.9),
      magicalPenetration: Math.round(pen * 0.9),
      speed: spd + 3,
      hit: hit + 6,
      evasion: eva + 6,
      critical: crit + 8,
      criticalDamage: Number((critDamage + 0.04).toFixed(2)),
      qiRecovery: Math.round(qrec * 1.1),
      [ELEMENT_BOOST_KEY[proto.element]]: boost + 8,
      ...buildResistMap(proto.element, proto.weakElement, mainResist, otherResist, weakResist),
    })

    const passives: readonly BattlePassive[] = [
      {
        id: `塔守·F${floor}·${proto.passiveName}`,
        name: proto.passiveName,
        description: `对手每次行动后造成 ${passiveDamage} 点固定${proto.element}属性伤害。`,
        trigger: "on_opponent_action",
        element: proto.element,
        fixedDamage: passiveDamage,
      },
    ]

    const qBase = Math.max(8, Math.round(maxQi * 0.12))
    const moves: readonly BattleMove[] = [
      combo(
        `塔技·${floor}·${proto.comboName}`,
        proto.comboName,
        proto.element,
        [{ type: "physical", multiplier: 0.85 }, { type: "magical", multiplier: 0.85 }],
        qBase,
        2,
      ),
      charged(
        `塔技·${floor}·${proto.heavyName}`,
        proto.heavyName,
        proto.element,
        2.15,
        Math.round(qBase * 1.35),
        "magical",
        0.45,
      ),
      guard(
        `塔技·${floor}·${proto.shieldName}`,
        proto.shieldName,
        Math.round(hp * 0.1),
        0.06,
        qBase,
        Math.round(hp * 0.04),
        0.03,
      ),
    ]

    return {
      floor,
      stage: band.stage,
      stageLabel,
      bossTier,
      isBoss: true,
      guardianId,
      guardianName,
      description: `【小首领】镇守第 ${floor} 层的${proto.baseName}投影，施展「${proto.passiveName}」压迫对手，惧${proto.weakElement}行克制。`,
      firstClearRewards: {
        stones: rewards.stones,
        exp: rewards.exp,
        currencies: rewards.currencies,
        items: rewards.items,
      },
      sweepYield: {
        stones: rewards.sweepStones,
        exp: rewards.sweepExp,
        currencies: rewards.sweepCurrencies,
      },
      guardian: {
        id: guardianId,
        name: guardianName,
        element: proto.element,
        stats: fighterStats,
        hp: fighterStats.maxHp,
        qi: Math.floor(fighterStats.maxQi * 0.7),
        moves,
        passives,
      },
    }
  }

  // —— 3. 大首领层（12 层：每 20 层非 100 倍数，6 大差异化机制轮换 + 弱点破局指引） ——
  if (bossTier === "major_boss") {
    const cfg = MAJOR_BOSS_CONFIGS[floor]!
    const proto = BOSS_PROTOTYPES[cfg.protoIndex]!
    const meta = MAJOR_MECHANIC_META[cfg.mechanicIndex]!
    const guardianId = `塔守·${String(floor).padStart(2, "0")}·${cfg.guardianName}`
    const stageIdx = band.stage === "炼气" ? 0 : band.stage === "筑基" ? 1 : band.stage === "金丹" ? 2 : 3
    const weakResist = -(46 + stageIdx * 4) // -46 .. -58
    const nonWeakMain = 66 + stageIdx * 18
    const nonWeakOther = 52 + stageIdx * 16

    const isIronWall = cfg.mechanicIndex === 0
    const isPhantom = cfg.mechanicIndex === 2
    const physicalDefense = isIronWall ? Math.round(def * 1.28) : def
    const magicalDefense = isIronWall ? Math.round(def * 0.92) : def
    const evasionBonus = isPhantom ? 36 + stageIdx * 24 : 0
    const speedBonus = isPhantom ? 14 + stageIdx * 6 : 0

    const fighterStats = stats({
      maxHp: hp,
      maxQi,
      physicalAttack: atk,
      magicalAttack: atk,
      physicalDefense,
      magicalDefense,
      physicalPenetration: Math.round(pen * 1.2),
      magicalPenetration: Math.round(pen * 1.2),
      speed: spd + speedBonus,
      hit: hit + 12,
      evasion: eva + evasionBonus,
      critical: crit + 14,
      criticalDamage: Number((critDamage + 0.08).toFixed(2)),
      qiRecovery: Math.round(qrec * 1.25),
      [ELEMENT_BOOST_KEY[proto.element]]: boost + 18,
      ...buildResistMap(proto.element, proto.weakElement, nonWeakMain, nonWeakOther, weakResist),
    })

    const qBase = Math.max(12, Math.round(maxQi * 0.14))
    let passives: readonly BattlePassive[]
    let moves: readonly BattleMove[]

    if (cfg.mechanicIndex === 0) {
      // ① 玄甲铁壁：高物防 + 每 3 行动重盾 + 蓄力重击（统一 thornDmg 消除描述与数值漂移）
      const thornDmg = Math.max(8, Math.round(atk * 0.16))
      passives = [
        {
          id: `塔守·F${floor}·玄甲重障`,
          name: "玄甲重障",
          description: "每 3 次自身行动自动凝结厚重玄甲护盾并略微提升双防。",
          trigger: "on_self_action",
          everyActions: 3,
          selfShield: {
            id: `玄甲重障盾·F${floor}`,
            category: "technique",
            amount: Math.round(hp * 0.08),
            maxHpRatio: 0.08,
            cooldownActions: 0,
            cooldownSeasons: 1,
            retainActions: 2,
          },
          selfBuff: {
            id: `玄甲固守·F${floor}`,
            name: "玄甲固守",
            modifiers: [{ stat: "physicalDefense", kind: "percent", value: 0.12 }],
            duration: 3,
            reapply: "refresh",
            maxStacks: 1,
          },
        },
        {
          id: `塔守·F${floor}·${proto.passiveName}`,
          name: proto.passiveName,
          description: `对手每次行动后震落 ${thornDmg} 点${proto.element}属性反震伤（受属抗影响）。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: thornDmg,
          scaleWithTargetResist: true,
        },
      ]
      moves = [
        charged(`塔技·${floor}·蓄力震岳`, "蓄力震岳", proto.element, 2.55, Math.round(qBase * 1.4), "physical", 0.7),
        combo(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, [{ type: "physical", multiplier: 0.9 }, { type: "physical", multiplier: 0.9 }], qBase, 2),
        guard(`塔技·${floor}·${proto.shieldName}`, proto.shieldName, Math.round(hp * 0.12), 0.08, qBase),
      ]
    } else if (cfg.mechanicIndex === 1) {
      // ② 焚脉领域：高额 scaleWithTargetResist 领域 + 减抗 Debuff
      const domainDmg = Math.max(12, Math.round(atk * 0.25))
      passives = [
        {
          id: `塔守·F${floor}·焚脉领域`,
          name: `${proto.element}脉领域`,
          description: `对手每次行动承受 ${domainDmg} 点${proto.element}领域伤害（随目标${proto.element}抗缩放）。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: domainDmg,
          scaleWithTargetResist: true,
        },
      ]
      moves = [
        debuffStrike(
          `塔技·${floor}·蚀抗劫焰`,
          "蚀抗劫焰",
          proto.element,
          "magical",
          1.42,
          qBase,
          2,
          `蚀抗·F${floor}`,
          `${proto.element}抗削蚀`,
          [{ stat: ELEMENT_RESIST_KEY[proto.element], kind: "flat", value: -(18 + stageIdx * 8) }],
        ),
        combo(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, [{ type: "magical", multiplier: 0.95 }, { type: "magical", multiplier: 0.95 }], qBase, 2),
        charged(`塔技·${floor}·${proto.heavyName}`, proto.heavyName, proto.element, 2.4, Math.round(qBase * 1.45), "magical"),
      ]
    } else if (cfg.mechanicIndex === 2) {
      // ③ 幻影疾风：高闪避 + 每 3 行动提闪提速 + 多段快攻
      const bladeDmg = Math.max(8, Math.round(atk * 0.14))
      passives = [
        {
          id: `塔守·F${floor}·残影凌虚`,
          name: "残影凌虚",
          description: "每 3 次自身行动激发残影增益，提升闪避与速度。",
          trigger: "on_self_action",
          everyActions: 3,
          selfBuff: {
            id: `疾风残影·F${floor}`,
            name: "疾风残影",
            modifiers: [
              { stat: "evasion", kind: "flat", value: 26 + stageIdx * 14 },
              { stat: "speed", kind: "flat", value: 12 + stageIdx * 4 },
            ],
            duration: 3,
            reapply: "refresh",
            maxStacks: 1,
          },
        },
        {
          id: `塔守·F${floor}·${proto.passiveName}`,
          name: proto.passiveName,
          description: `对手每次行动后掠斩 ${bladeDmg} 点${proto.element}属性风刃（受属抗影响）。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: bladeDmg,
          scaleWithTargetResist: true,
        },
      ]
      moves = [
        combo(
          `塔技·${floor}·疾风三连`,
          "疾风三连",
          proto.element,
          [{ type: "physical", multiplier: 0.72 }, { type: "magical", multiplier: 0.72 }, { type: "physical", multiplier: 0.72 }],
          qBase,
          2,
        ),
        roar(`塔技·${floor}·影踪步`, "影踪步", "evasion", 28 + stageIdx * 12, qBase),
        strike(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, 1.38, Math.round(qBase * 0.8), 1, "physical"),
      ]
    } else if (cfg.mechanicIndex === 3) {
      // ④ 破罡噬盾：1.85x 无盾惩戒领域
      const domainDmg = Math.max(10, Math.round(atk * 0.2))
      passives = [
        {
          id: `塔守·F${floor}·破罡噬盾`,
          name: "破罡噬盾",
          description: `对手每次行动承受 ${domainDmg} 点${proto.element}伤害；若无护盾则伤害提升至 1.85 倍。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: domainDmg,
          unshieldedMultiplier: 1.85,
        },
      ]
      moves = [
        combo(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, [{ type: "physical", multiplier: 0.96 }, { type: "magical", multiplier: 0.96 }], qBase, 2),
        charged(`塔技·${floor}·${proto.heavyName}`, proto.heavyName, proto.element, 2.5, Math.round(qBase * 1.4), "physical", 0.6),
        guard(`塔技·${floor}·${proto.shieldName}`, proto.shieldName, Math.round(hp * 0.1), 0.08, qBase),
      ]
    } else if (cfg.mechanicIndex === 4) {
      // ⑤ 生生不息：每 3 行动叠攻软狂暴 + 回血护障
      const regenAuraDmg = Math.max(8, Math.round(atk * 0.15))
      passives = [
        {
          id: `塔守·F${floor}·叠锋狂暴`,
          name: "叠锋狂暴",
          description: "每 3 次自身行动叠加 10% 双攻（最多 5 层），拖入长战愈发凶猛。",
          trigger: "on_self_action",
          everyActions: 3,
          selfBuff: {
            id: `叠锋·F${floor}`,
            name: "叠锋狂意",
            modifiers: [
              { stat: "physicalAttack", kind: "percent", value: 0.1 },
              { stat: "magicalAttack", kind: "percent", value: 0.1 },
            ],
            duration: 99,
            reapply: "stack",
            maxStacks: 5,
          },
        },
        {
          id: `塔守·F${floor}·${proto.passiveName}`,
          name: proto.passiveName,
          description: `对手每次行动承受 ${regenAuraDmg} 点${proto.element}属性伤害。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: regenAuraDmg,
        },
      ]
      moves = [
        guard(
          `塔技·${floor}·生生护障`,
          "生生护障",
          Math.round(hp * 0.1),
          0.08,
          qBase,
          Math.round(hp * 0.05),
          0.05,
        ),
        combo(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, [{ type: "magical", multiplier: 0.95 }, { type: "physical", multiplier: 0.95 }], qBase, 2),
        charged(`塔技·${floor}·${proto.heavyName}`, proto.heavyName, proto.element, 2.35, Math.round(qBase * 1.4), "magical"),
      ]
    } else {
      // ⑥ 镇魂截脉：高频打断 + 削减回气/速度
      const sealDmg = Math.max(10, Math.round(atk * 0.17))
      passives = [
        {
          id: `塔守·F${floor}·镇魂截脉`,
          name: "镇魂截脉",
          description: `对手每次行动承受 ${sealDmg} 点${proto.element}伤害（受属抗影响）。`,
          trigger: "on_opponent_action",
          element: proto.element,
          fixedDamage: sealDmg,
          scaleWithTargetResist: true,
        },
      ]
      moves = [
        debuffStrike(
          `塔技·${floor}·截脉封灵`,
          "截脉封灵",
          proto.element,
          "magical",
          1.38,
          qBase,
          2,
          `滞气·F${floor}`,
          "滞气封锋",
          [
            { stat: "qiRecoveryEfficiency", kind: "flat", value: -0.25 },
            { stat: "speed", kind: "flat", value: -(12 + stageIdx * 5) },
          ],
          0.85,
        ),
        combo(`塔技·${floor}·${proto.comboName}`, proto.comboName, proto.element, [{ type: "physical", multiplier: 0.9 }, { type: "magical", multiplier: 0.95 }], qBase, 2),
        charged(`塔技·${floor}·${proto.heavyName}`, proto.heavyName, proto.element, 2.35, Math.round(qBase * 1.35), "physical", 0.8),
      ]
    }

    return {
      floor,
      stage: band.stage,
      stageLabel,
      bossTier,
      isBoss: true,
      mechanicTitle: meta.title,
      tacticalHint: `${meta.hint} 本关弱点：【${proto.weakElement}】。`,
      guardianId,
      guardianName: cfg.guardianName,
      description: `【大首领】${meta.title}。${cfg.guardianName}镇守第 ${floor} 层关隘，非弱点四系高抗，唯留【${proto.weakElement}】破绽${cfg.unlockBeastId ? `，首通收服「${cfg.unlockBeastId}」` : ""}。`,
      firstClearRewards: {
        stones: rewards.stones,
        exp: rewards.exp,
        currencies: rewards.currencies,
        items: rewards.items,
        ...(rewards.unlockBeastId ? { unlockBeastId: rewards.unlockBeastId } : {}),
      },
      sweepYield: {
        stones: rewards.sweepStones,
        exp: rewards.sweepExp,
        currencies: rewards.sweepCurrencies,
      },
      guardian: {
        id: guardianId,
        name: cfg.guardianName,
        element: proto.element,
        stats: fighterStats,
        hp: fighterStats.maxHp,
        qi: Math.floor(fighterStats.maxQi * 0.8),
        moves,
        passives,
      },
    }
  }

  // —— 4. 百层终局首领层（F100 / F200 / F300：三项独特被动 + 四大专属招式） ——
  const finale = FINALE_BOSS_CONFIGS[floor]!
  const proto = BOSS_PROTOTYPES[finale.protoIndex]!
  const guardianId = `塔守·${String(floor).padStart(2, "0")}·${finale.guardianName}`
  const counterEl = COUNTER_ELEMENT[proto.element]
  const stageIdx = floor === 100 ? 1 : floor === 200 ? 2 : 3

  const fighterStats = stats({
    maxHp: hp,
    maxQi,
    physicalAttack: atk,
    magicalAttack: atk,
    physicalDefense: Math.round(def * 0.96),
    magicalDefense: def,
    physicalPenetration: Math.round(pen * 1.45),
    magicalPenetration: Math.round(pen * 1.5),
    speed: spd + 8,
    hit: hit + 26,
    evasion: eva + 22,
    critical: crit + 24,
    criticalDamage: Number((critDamage + 0.14).toFixed(2)),
    qiRecovery: Math.round(qrec * 1.4),
    [ELEMENT_BOOST_KEY[proto.element]]: boost + 32,
    ...buildResistMap(proto.element, proto.weakElement, finale.resistBase + 16, finale.resistBase, finale.weakResist),
  })

  const passives: readonly BattlePassive[] = [
    {
      id: `塔守·F${floor}·${finale.domainName}`,
      name: finale.domainName,
      description: `对手每次行动承受 ${finale.domainBaseDamage} 点${proto.element}领域伤（随目标${proto.element}抗缩放）；若无护盾则再乘 ${finale.unshieldedMultiplier} 倍。`,
      trigger: "on_opponent_action",
      element: proto.element,
      fixedDamage: finale.domainBaseDamage,
      scaleWithTargetResist: true,
      unshieldedMultiplier: finale.unshieldedMultiplier,
    },
    {
      id: `塔守·F${floor}·${finale.enrageName}`,
      name: finale.enrageName,
      description: `每 3 次自身行动叠加 ${Math.round(finale.enrageAtkPct * 100)}% 双攻（最多 5 层），越战越强。`,
      trigger: "on_self_action",
      everyActions: 3,
      selfBuff: {
        id: `${finale.enrageName}·F${floor}`,
        name: finale.enrageName,
        modifiers: [
          { stat: "physicalAttack", kind: "percent", value: finale.enrageAtkPct },
          { stat: "magicalAttack", kind: "percent", value: finale.enrageAtkPct },
          { stat: finale.enrageCritOrCd.stat, kind: "flat", value: finale.enrageCritOrCd.value },
        ],
        duration: 99,
        reapply: "stack",
        maxStacks: 5,
      },
    },
    {
      id: `塔守·F${floor}·${finale.awakenName}`,
      name: finale.awakenName,
      description: `气血低于 ${Math.round(finale.awakenHpRatio * 100)}% 时单次触发二阶段觉醒：回复 ${Math.round(finale.awakenHealRatio * 100)}% 最大气血、展开重盾并提升攻防速度。`,
      trigger: "on_self_action",
      hpBelowRatio: finale.awakenHpRatio,
      maxTriggers: 1,
      selfHealRatio: finale.awakenHealRatio,
      selfShield: {
        id: `${finale.awakenName}盾·F${floor}`,
        category: "technique",
        amount: Math.round(hp * 0.08),
        maxHpRatio: finale.awakenShieldRatio,
        cooldownActions: 0,
        cooldownSeasons: 1,
        retainActions: 2,
      },
      selfBuff: {
        id: `${finale.awakenName}神姿·F${floor}`,
        name: `${finale.awakenName}神姿`,
        modifiers: [
          { stat: "physicalAttack", kind: "percent", value: 0.16 },
          { stat: "magicalAttack", kind: "percent", value: 0.16 },
          { stat: "speed", kind: "flat", value: 14 },
          { stat: "shieldPower", kind: "flat", value: 0.12 },
        ],
        duration: 4,
        reapply: "refresh",
        maxStacks: 1,
      },
    },
  ]

  const qBase = Math.max(20, Math.round(maxQi * 0.14))
  const moves: readonly BattleMove[] = [
    combo(
      `塔技·${floor}·${proto.comboName}`,
      proto.comboName,
      proto.element,
      [
        { type: "magical", multiplier: 1.05 },
        { type: "magical", multiplier: 1.05 },
        { type: "physical", multiplier: 0.9 },
      ],
      qBase,
      2,
    ),
    charged(
      `塔技·${floor}·${proto.heavyName}`,
      proto.heavyName,
      proto.element,
      2.65,
      Math.round(qBase * 1.4),
      floor === 100 || floor === 200 ? "physical" : "magical",
      0.85,
    ),
    debuffStrike(
      `塔技·${floor}·蚀域断脉`,
      floor === 100 ? "玄黄震脉" : floor === 200 ? "霜锋蚀脉" : "赤炎蚀抗",
      proto.element,
      "magical",
      1.45,
      qBase,
      3,
      `终局蚀抗·F${floor}`,
      `${proto.element}域蚀脉`,
      [
        { stat: ELEMENT_RESIST_KEY[proto.element], kind: "flat", value: -(16 + stageIdx * 8) },
        { stat: "qiRecoveryEfficiency", kind: "flat", value: -0.2 },
      ],
    ),
    guard(
      `塔技·${floor}·${proto.shieldName}`,
      proto.shieldName,
      Math.round(hp * 0.1),
      0.12,
      Math.round(qBase * 0.95),
      Math.round(hp * 0.04),
      0.06,
    ),
  ]

  return {
    floor,
    stage: band.stage,
    stageLabel,
    bossTier,
    isBoss: true,
    mechanicTitle: finale.mechanicTitle,
    tacticalHint: `${finale.tacticalHint}（克制逆鳞：${counterEl === proto.weakElement ? counterEl : proto.weakElement}）`,
    guardianId,
    guardianName: finale.guardianName,
    description: `【百层终局首领】镇压第 ${floor} 重绝巅的${finale.guardianName}，执掌「${finale.mechanicTitle}」，非弱点四系近乎绝法，首通收服「${finale.unlockBeastId}」。`,
    firstClearRewards: {
      stones: rewards.stones,
      exp: rewards.exp,
      currencies: rewards.currencies,
      items: rewards.items,
      unlockBeastId: finale.unlockBeastId,
    },
    sweepYield: {
      stones: rewards.sweepStones,
      exp: rewards.sweepExp,
      currencies: rewards.sweepCurrencies,
    },
    guardian: {
      id: guardianId,
      name: finale.guardianName,
      element: proto.element,
      stats: fighterStats,
      hp: fighterStats.maxHp,
      qi: Math.floor(fighterStats.maxQi * 0.85),
      moves,
      passives,
    },
  }
}

export const PAGODA_FLOORS: readonly PagodaFloorDefinition[] = Array.from(
  { length: 300 },
  (_, index) => buildFloor(index + 1),
)

/** 25 枚永久道号：按试炼塔里程碑层位递增解锁，生效最高已解锁道号的属性加成。 */
interface TitleSpec {
  readonly requiredFloor: number
  readonly name: string
  readonly description: string
  readonly maxHp: number
  readonly physicalAttack: number
  readonly magicalAttack: number
  readonly physicalDefense?: number
  readonly magicalDefense?: number
  readonly penetration?: number
  readonly speed?: number
  readonly critical?: number
  readonly criticalDamage?: number
  readonly shieldPower?: number
  readonly cultivationSpeed?: number
}

const TITLE_SPECS: readonly TitleSpec[] = [
  { requiredFloor: 5, name: "破阵新秀", description: "初破试炼塔五重阵幕，首斩小首领，气血与攻势初显锋芒。", maxHp: 45, physicalAttack: 7, magicalAttack: 7 },
  { requiredFloor: 10, name: "初涉灵阶", description: "连过十重古塔，根基愈发沉稳。", maxHp: 75, physicalAttack: 12, magicalAttack: 12, critical: 6 },
  { requiredFloor: 15, name: "斩关锐卒", description: "锋芒渐露，已可从容应对塔内守关灵卫。", maxHp: 110, physicalAttack: 18, magicalAttack: 18, critical: 10 },
  { requiredFloor: 20, name: "玄甲破壁人", description: "首破第二十重大首领玄甲铁壁，双防与攻势齐进。", maxHp: 160, physicalAttack: 26, magicalAttack: 28, physicalDefense: 14, magicalDefense: 14, critical: 12 },
  { requiredFloor: 30, name: "焚塔踏云客", description: "三十重云梯踩于足下，灵识迅疾锐利。", maxHp: 215, physicalAttack: 35, magicalAttack: 38, physicalDefense: 20, magicalDefense: 20, speed: 4, critical: 15, cultivationSpeed: 0.05 },
  { requiredFloor: 40, name: "炼气镇塔人", description: "镇压炼气绝巅离火金猊真影，炼气境独步群修。", maxHp: 280, physicalAttack: 46, magicalAttack: 50, physicalDefense: 26, magicalDefense: 28, speed: 6, critical: 18, cultivationSpeed: 0.07 },
  { requiredFloor: 50, name: "筑基启途者", description: "踏入筑基塔域五十重，道心坚如磐石。", maxHp: 380, physicalAttack: 60, magicalAttack: 66, physicalDefense: 36, magicalDefense: 38, speed: 8, critical: 22, cultivationSpeed: 0.08 },
  { requiredFloor: 60, name: "逐影问锋客", description: "破开筑基幻影疾风大首领，身法精准愈精。", maxHp: 500, physicalAttack: 78, magicalAttack: 86, physicalDefense: 48, magicalDefense: 52, penetration: 12, speed: 10, critical: 26, cultivationSpeed: 0.1 },
  { requiredFloor: 70, name: "破雾登仙徒", description: "连穿七十重灵雾关隘，筑基威压隐现。", maxHp: 650, physicalAttack: 100, magicalAttack: 112, physicalDefense: 62, magicalDefense: 66, penetration: 18, speed: 12, critical: 30, cultivationSpeed: 0.11 },
  { requiredFloor: 80, name: "护罡伏魔人", description: "扛过破罡噬盾大首领惩戒，护盾与攻伐并进。", maxHp: 820, physicalAttack: 126, magicalAttack: 142, physicalDefense: 78, magicalDefense: 84, penetration: 24, speed: 14, critical: 34, shieldPower: 0.04, cultivationSpeed: 0.12 },
  { requiredFloor: 90, name: "百层前驱", description: "叩响百层天门前关，距筑基绝巅仅一步之遥。", maxHp: 1020, physicalAttack: 156, magicalAttack: 176, physicalDefense: 98, magicalDefense: 106, penetration: 32, speed: 16, critical: 40, criticalDamage: 0.06, shieldPower: 0.05, cultivationSpeed: 0.13 },
  { requiredFloor: 100, name: "百重筑基镇塔尊", description: "斩落第 100 层镇岳麒麟神影，筑基绝巅百重留名。", maxHp: 1320, physicalAttack: 196, magicalAttack: 224, physicalDefense: 124, magicalDefense: 136, penetration: 42, speed: 18, critical: 48, criticalDamage: 0.1, shieldPower: 0.07, cultivationSpeed: 0.15 },
  { requiredFloor: 115, name: "金丹初照客", description: "金丹初映塔穹，百十五重尽数俯首。", maxHp: 1700, physicalAttack: 248, magicalAttack: 282, physicalDefense: 156, magicalDefense: 170, penetration: 54, speed: 20, critical: 54, criticalDamage: 0.12, shieldPower: 0.08, cultivationSpeed: 0.16 },
  { requiredFloor: 130, name: "伐木摧炎使", description: "踏过百三十重炎林关隘，五行运转自如。", maxHp: 2150, physicalAttack: 306, magicalAttack: 348, physicalDefense: 192, magicalDefense: 210, penetration: 66, speed: 22, critical: 60, criticalDamage: 0.14, shieldPower: 0.09, cultivationSpeed: 0.17 },
  { requiredFloor: 145, name: "截脉破阵主", description: "突破镇魂截脉大首领封锁，战心沉静无滞。", maxHp: 2680, physicalAttack: 372, magicalAttack: 425, physicalDefense: 234, magicalDefense: 256, penetration: 80, speed: 25, critical: 68, criticalDamage: 0.16, shieldPower: 0.1, cultivationSpeed: 0.18 },
  { requiredFloor: 160, name: "铁壁碎星人", description: "百六十重玄甲大首领亦难阻一往无前之锋。", maxHp: 3260, physicalAttack: 444, magicalAttack: 508, physicalDefense: 280, magicalDefense: 306, penetration: 94, speed: 28, critical: 74, criticalDamage: 0.18, shieldPower: 0.11, cultivationSpeed: 0.19 },
  { requiredFloor: 180, name: "紫府论道仙", description: "横扫百八十重法相大首领，紫府神光耀塔。", maxHp: 3960, physicalAttack: 525, magicalAttack: 602, physicalDefense: 332, magicalDefense: 364, penetration: 110, speed: 30, critical: 82, criticalDamage: 0.2, shieldPower: 0.12, cultivationSpeed: 0.21 },
  { requiredFloor: 200, name: "二百重金丹剑圣", description: "破灭第 200 层太白剑灵真君，金丹绝巅剑威震世。", maxHp: 4850, physicalAttack: 625, magicalAttack: 720, physicalDefense: 396, magicalDefense: 438, penetration: 132, speed: 34, critical: 92, criticalDamage: 0.24, shieldPower: 0.14, cultivationSpeed: 0.23 },
  { requiredFloor: 215, name: "元婴踏虚君", description: "元婴御空直上二百十五重，万法渐归掌控。", maxHp: 5400, physicalAttack: 690, magicalAttack: 800, physicalDefense: 445, magicalDefense: 492, penetration: 148, speed: 36, critical: 98, criticalDamage: 0.25, shieldPower: 0.15, cultivationSpeed: 0.24 },
  { requiredFloor: 230, name: "九霄逐风使", description: "二百三十重风雷试炼，疾步无踪。", maxHp: 5980, physicalAttack: 755, magicalAttack: 878, physicalDefense: 492, magicalDefense: 546, penetration: 164, speed: 38, critical: 104, criticalDamage: 0.27, shieldPower: 0.16, cultivationSpeed: 0.25 },
  { requiredFloor: 245, name: "破罡玄黄尊", description: "镇服元婴破罡巨魁，道躯与神盾俱臻化境。", maxHp: 6520, physicalAttack: 816, magicalAttack: 952, physicalDefense: 538, magicalDefense: 598, penetration: 180, speed: 41, critical: 110, criticalDamage: 0.28, shieldPower: 0.17, cultivationSpeed: 0.26 },
  { requiredFloor: 260, name: "万劫证道仙", description: "历经二百六十重劫阵不倒，道心不朽。", maxHp: 7050, physicalAttack: 872, magicalAttack: 1020, physicalDefense: 582, magicalDefense: 646, penetration: 196, speed: 43, critical: 116, criticalDamage: 0.3, shieldPower: 0.18, cultivationSpeed: 0.27 },
  { requiredFloor: 280, name: "太虚无双圣", description: "荡平二百八十重大首领炎影，绝巅近在咫尺。", maxHp: 7520, physicalAttack: 922, magicalAttack: 1080, physicalDefense: 622, magicalDefense: 690, penetration: 212, speed: 46, critical: 122, criticalDamage: 0.32, shieldPower: 0.19, cultivationSpeed: 0.29 },
  { requiredFloor: 290, name: "绝巅临天主", description: "临门十步俯瞰三百重古塔，诸天神影尽避锋芒。", maxHp: 7880, physicalAttack: 955, magicalAttack: 1118, physicalDefense: 650, magicalDefense: 722, penetration: 226, speed: 48, critical: 128, criticalDamage: 0.34, shieldPower: 0.2, cultivationSpeed: 0.3 },
  { requiredFloor: 300, name: "三百重万古塔尊", description: "登临三百重绝巅斩落九天朱雀道尊，万古长存无上尊号。", maxHp: 8500, physicalAttack: 1020, magicalAttack: 1200, physicalDefense: 700, magicalDefense: 780, penetration: 250, speed: 52, critical: 140, criticalDamage: 0.38, shieldPower: 0.22, cultivationSpeed: 0.32 },
]

export const PAGODA_DAO_TITLES: readonly PagodaDaoTitleDefinition[] = TITLE_SPECS.map((spec) => ({
  id: spec.name,
  name: spec.name,
  requiredFloor: spec.requiredFloor,
  description: spec.description,
  modifiers: [
    { stat: "maxHp", kind: "flat", value: spec.maxHp },
    { stat: "physicalAttack", kind: "flat", value: spec.physicalAttack },
    { stat: "magicalAttack", kind: "flat", value: spec.magicalAttack },
    ...(spec.physicalDefense ? [{ stat: "physicalDefense" as const, kind: "flat" as const, value: spec.physicalDefense }] : []),
    ...(spec.magicalDefense ? [{ stat: "magicalDefense" as const, kind: "flat" as const, value: spec.magicalDefense }] : []),
    ...(spec.penetration
      ? [
          { stat: "physicalPenetration" as const, kind: "flat" as const, value: spec.penetration },
          { stat: "magicalPenetration" as const, kind: "flat" as const, value: spec.penetration },
        ]
      : []),
    ...(spec.speed ? [{ stat: "speed" as const, kind: "flat" as const, value: spec.speed }] : []),
    ...(spec.critical ? [{ stat: "critical" as const, kind: "flat" as const, value: spec.critical }] : []),
    ...(spec.criticalDamage ? [{ stat: "criticalDamage" as const, kind: "flat" as const, value: spec.criticalDamage }] : []),
    ...(spec.shieldPower ? [{ stat: "shieldPower" as const, kind: "flat" as const, value: spec.shieldPower }] : []),
    ...(spec.cultivationSpeed ? [{ stat: "cultivationSpeed" as const, kind: "flat" as const, value: spec.cultivationSpeed }] : []),
  ],
}))

export const PAGODA_CONFIG: PagodaConfig = {
  totalFloors: 300,
  sweepCooldownSeasons: 4,
  floors: PAGODA_FLOORS,
  titles: PAGODA_DAO_TITLES,
}

function freezeDeep(value: unknown): void {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freezeDeep)
    Object.freeze(value)
  }
}
freezeDeep(PAGODA_CONFIG)
