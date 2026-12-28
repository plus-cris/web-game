import type { LifeEventPoolDefinition } from "../../../modules/life-events/index.ts"

/**
 * 生产人生事件内容表（6 池，共 96 个事件）：
 * - 终局（order 0，5 个）：全部无分支直出死亡事件，skipRollIfNoEligible=true，非终局季度零 RNG 消耗；
 *   含寿尽、天劫（仅突破大境界与雷劫化形战斗失败触发，优先于普通战斗失败死亡）、战败、走火入魔、气血耗尽。
 * - 遭遇（order 10，15 个）：覆盖凡人(0)～元婴大圆满(16)，启用以玩家当前境界序号
 *   为均值的离散高斯正态分布权重（realmGaussian: { sigma: 0.85, maxAbove: 1 }）。
 * - 季恢复（order 50，5 个）
 * - 修炼（order 20，18 个，含「小境界突破」5 因子 4 分支鉴定与「寿尽渡劫」动态权重必触发）
 * - 日常（order 30，22 个）
 * - 奇遇（order 40，31 个）
 *
 * 多样性指标：
 * - 全部 96 个事件均有唯一剧情描述（description）与事件链调度说明（chainSchedule）。
 * - 除「遭遇」(15)、「季恢复」(5) 与「终局」(5) 外的 71 个事件中，66 个（93.0% ≥ 80%）拥有 3～6 个
 *   融合标记联动、宗门/试炼塔条件、炼器/灵兽/贡献联动、属性阶梯、主灵根特化、资源/境界门槛与风险取舍的差异化分支。
 * - 所有 Outcome ID、事件 ID 与 Flag Key 均为纯中文。
 * - 所有传授非主灵根功法的事件必带 technique.active 前置条件。
 */
export const LIFE_EVENT_POOLS = [
  {
    id: "终局",
    order: 0,
    conditions: [{ type: "life.alive" }],
    selection: {
      draws: 1,
      triggerChance: 1,
      replacement: false,
      skipRollIfNoEligible: true,
    },
    events: [
      {
        id: "寿终正寝",
        description: "岁华流转，气海渐归寂静，你回望一生仙凡旧事，在静室之中安然合目而逝。",
        chainSchedule: "独立事件（无上下游链调度；由角色寿元上限判定触发）",
        conditions: [{ type: "life.lifespan_reached" }],
        weight: 100,
        maxOccurrences: 1,
        effects: [{ type: "character.die", cause: "寿尽" }],
      },
      {
        id: "天雷劫陨",
        description: "铅云骤合，紫白劫雷撕裂苍穹直贯头顶，天地威压锁死周身退路，生死只在瞬息。",
        chainSchedule: "【天劫链 · 终局】无分支直出终局事件（priority=20，严格优先于普通战斗失败死亡「重伤败亡」） ｜ 上游：仅由突破大境界与雷劫化形战斗失败触发（战败即时触发，平局存活置「突破引动天劫」） ｜ 本节点：读「突破引动天劫」，持有「避雷法阵」时免疫抽取 ｜ 下游：天劫陨落",
        priority: 20,
        conditions: [
          { type: "flag.exists", key: "突破引动天劫" },
          { type: "flag.not_exists", key: "避雷法阵" },
        ],
        weight: 100,
        effects: [{ type: "character.die", cause: "天劫" }],
      },
      {
        id: "重伤败亡",
        description: "旧创崩裂，经脉中残余敌意如附骨之疽疯狂侵蚀生机，你单膝跪地咳出血沫。",
        chainSchedule: "【战败与血煞链 · 终局】无分支直出终局事件（priority=10，低于「天雷劫陨」） ｜ 上游：遭遇平局 / 虚空裂隙 / 雷池淬体 ｜ 本节点：读「败战道伤」且气血≤60，持有「医修续命」时免疫抽取 ｜ 下游：战败陨落",
        priority: 10,
        conditions: [
          { type: "flag.exists", key: "败战道伤" },
          { type: "resource.at_most", resource: "气血", value: 60 },
          { type: "flag.not_exists", key: "医修续命" },
        ],
        weight: 100,
        effects: [{ type: "character.die", cause: "战败" }],
      },
      {
        id: "心魔噬体",
        description: "识海翻涌如墨，过往执念与杀戮幻象层层扑来，真气枯竭之际心防彻底崩塌。",
        chainSchedule: "【剑魔与心魔链 · 终局】无分支直出终局事件 ｜ 上游：强行冲关 / 剑魔反噬 / 魔修诱道 / 域外天魔探子 ｜ 本节点：读「心魔深种」且真气≤60，持有「清心道印」时免疫抽取 ｜ 下游：走火入魔陨落",
        conditions: [
          { type: "flag.exists", key: "心魔深种" },
          { type: "resource.at_most", resource: "真气", value: 60 },
          { type: "flag.not_exists", key: "清心道印" },
        ],
        weight: 100,
        effects: [{ type: "character.die", cause: "走火入魔" }],
      },
      {
        id: "血枯神散",
        description: "寒毒沿督脉彻底锁死心脉，霜气自眉心蔓延至四肢百骸，最后一缕血气随之散尽。",
        chainSchedule: "【寒毒与医修链 · 终局】无分支直出终局事件 ｜ 上游：寒潭采莲 / 寒毒发作 ｜ 本节点：读「寒毒入髓」且气血≤25，持有「医修续命」时免疫抽取 ｜ 下游：气血耗尽陨落",
        conditions: [
          { type: "flag.exists", key: "寒毒入髓" },
          { type: "resource.at_most", resource: "气血", value: 25 },
          { type: "flag.not_exists", key: "医修续命" },
        ],
        weight: 100,
        effects: [{ type: "character.die", cause: "气血耗尽" }],
      },
    ],
  },
  {
    id: "遭遇",
    order: 10,
    conditions: [{ type: "life.alive" }, { type: "age.at_least", value: 10 }],
    selection: {
      draws: 1,
      triggerChance: 0.015,
      replacement: false,
      realmGaussian: { sigma: 0.85, maxAbove: 1 },
    },
    events: [
      {
        id: "山道遇狼",
        description: "暮色压低山林，一头饿红了眼的灰毛野狼自乱石后伏低身躯拦住去路。",
        chainSchedule: "独立事件（无上下游链调度；凡人档位 realmIndex=0）",
        realmIndex: 0,
        conditions: [],
        weight: 10,
        cooldown: 4,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "山道野狼",
            victory: [
              { type: "resource.change", resource: "灵石", amount: 3 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "荒村恶匪",
        description: "荒废村口火光摇曳，恶匪横刀堵住逃难乡民，见你路过便狞笑着围拢上来。",
        chainSchedule: "【侠义链 · 起点】上游：无 ｜ 本节点：胜置「除匪安民」，平局置「败战道伤」 ｜ 下游：乡民感恩 / 重伤败亡",
        realmIndex: 0,
        conditions: [],
        weight: 10,
        cooldown: 6,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "荒村恶匪",
            victory: [
              { type: "resource.change", resource: "灵石", amount: 8 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "除匪安民" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "林间妖蛇",
        description: "潮湿古藤间骤然窜出赤斑毒蛇，信子吞吐间带着刺鼻腥气直扑面门。",
        chainSchedule: "【蛇窟链 · 起点】上游：无 ｜ 本节点：胜置「寻得蛇窟踪迹」 ｜ 下游：蛇窟灵草",
        realmIndex: 1,
        conditions: [],
        weight: 10,
        cooldown: 6,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "赤斑妖蛇",
            victory: [
              { type: "cultivation.add", amount: 10 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
              { type: "flag.set", key: "寻得蛇窟踪迹" },
            ],
          },
        ],
      },
      {
        id: "巡山伏妖",
        description: "山雾翻涌处传来低沉狼嚎，一头初开灵智的青鬃狼妖正在偷袭采药弟子。",
        chainSchedule: "【宗门悬赏链 · 起点】上游：无 ｜ 本节点：胜置「巡山立功」 ｜ 下游：宗门悬赏",
        realmIndex: 2,
        conditions: [],
        weight: 10,
        cooldown: 6,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "青鬃狼妖",
            victory: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "声望", amount: 5 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 2 },
              { type: "flag.set", key: "巡山立功" },
            ],
          },
        ],
      },
      {
        id: "邪修劫道",
        description: "古驿道旁阴风骤起，一名蒙面邪修祭出残破法器，冷笑声中封死了四周退路。",
        chainSchedule: "【血煞追杀链 · 起点】上游：无 ｜ 本节点：胜置「截获邪修密信」，平局置「败战道伤」 ｜ 下游：破译邪修密信 / 重伤败亡",
        realmIndex: 3,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "劫道散修",
            victory: [
              { type: "resource.change", resource: "灵石", amount: 18 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.set", key: "截获邪修密信" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "古冢守碑傀",
        description: "石门轻震，积灰千年的守碑石傀睁开双瞳符文，轰隆踏前挥拳镇压擅入者。",
        chainSchedule: "【剑冢链 · 交叉】上游：无 ｜ 本节点：胜置「古冢秘钥」 ｜ 下游：荒冢残碑 / 剑冢得承",
        realmIndex: 4,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "古冢守碑傀",
            victory: [
              { type: "cultivation.add", amount: 28 },
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "flag.set", key: "古冢秘钥" },
            ],
          },
        ],
      },
      {
        id: "黑市截杀",
        description: "走出暗巷瞬间寒芒贴背袭来，黑市影杀手早已盯上你怀中的财货与玉佩。",
        chainSchedule: "【黑市链 · 交叉】上游：无 ｜ 本节点：胜置「震慑黑市」，平局置「败战道伤」 ｜ 下游：坊市黑市 / 坊市摆摊 / 重伤败亡",
        realmIndex: 5,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "黑市影杀手",
            victory: [
              { type: "resource.change", resource: "灵石", amount: 35 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "flag.set", key: "震慑黑市" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "护友突围",
        description: "峡谷间血雾漫天，血煞巡山使率众围困一位同道，你拔剑驰援却陷入死战。",
        chainSchedule: "【同道知己链 · 中段】上游：无 ｜ 本节点：胜置「生死之交」，平局置「败战道伤」 ｜ 下游：知己赠宝 / 故人书信 / 重伤败亡",
        realmIndex: 6,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "血煞巡山使",
            victory: [
              { type: "cultivation.add", amount: 48 },
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "inventory.add_item", itemId: "筑基妖丹", amount: 1 },
              { type: "flag.set", key: "生死之交" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "古墟夺宝客",
        description: "残殿光柱刚落，一名飞剑流转的散修便抢先现身，冷眼喝令你交出古墟星图。",
        chainSchedule: "【星图古墟链 · 交叉】上游：无 ｜ 本节点：胜置「古墟星图线索」，平局置「败战道伤」 ｜ 下游：古墟星图 / 重伤败亡",
        realmIndex: 7,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "古墟夺宝客",
            victory: [
              { type: "resource.change", resource: "灵石", amount: 60 },
              { type: "inventory.add_item", itemId: "紫电飞剑", amount: 1 },
              { type: "flag.set", key: "古墟星图线索" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "荒原妖将",
        description: "大漠黄沙骤停，身披赤鳞战甲的妖将踏风而来，灼热妖罡震得空气微微扭曲。",
        chainSchedule: "独立事件（无上下游链调度；筑基大圆满档位 realmIndex=8）",
        realmIndex: 8,
        conditions: [],
        weight: 10,
        cooldown: 8,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "荒原赤瞳妖将",
            victory: [
              { type: "cultivation.add", amount: 75 },
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "inventory.add_item", itemId: "筑基培元丹", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "古墓旱魃",
        description: "地宫铜棺轰然掀开，干枯千年却仍携焦炎煞气的旱魃缓缓起身，目光锁定活人阳气。",
        chainSchedule: "【星图古墟链 · 交叉】上游：无 ｜ 本节点：胜置「古墓遗宝」 ｜ 下游：古墟星图",
        realmIndex: 9,
        conditions: [],
        weight: 10,
        cooldown: 10,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "古墓千年旱魃",
            victory: [
              { type: "cultivation.add", amount: 110 },
              { type: "inventory.add_item", itemId: "千年雪莲", amount: 1 },
              { type: "flag.set", key: "古墓遗宝" },
            ],
          },
        ],
      },
      {
        id: "血仇追杀",
        description: "血色遁光划破长空，血煞堂追魂长老亲临截杀，誓要夺回密信并取你性命。",
        chainSchedule: "【血煞追杀链 · 高潮】上游：无 ｜ 本节点：胜置「血煞伏诛」，平局置「败战道伤」 ｜ 下游：宗门悬赏 / 重伤败亡",
        realmIndex: 10,
        conditions: [],
        weight: 10,
        cooldown: 10,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "血煞堂追魂长老",
            victory: [
              { type: "cultivation.add", amount: 150 },
              { type: "resource.change", resource: "声望", amount: 22 },
              { type: "inventory.add_item", itemId: "金丹妖髓", amount: 1 },
              { type: "flag.set", key: "血煞伏诛" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
      {
        id: "域外天魔探子",
        description: "虚空泛起细碎涟漪，形貌诡谲的天魔探子悄无声息渗入灵阵，蚀魂魔音瞬间炸响。",
        chainSchedule: "【魔渊天魔链 · 起点】上游：无 ｜ 本节点：胜置「天魔印记」，平局置「心魔深种」 ｜ 下游：虚空裂隙 / 心魔噬体",
        realmIndex: 12,
        conditions: [],
        weight: 10,
        cooldown: 10,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "域外天魔探子",
            victory: [
              { type: "cultivation.add", amount: 240 },
              { type: "resource.change", resource: "声望", amount: 25 },
              { type: "inventory.add_item", itemId: "紫金凝道丹", amount: 1 },
              { type: "flag.set", key: "天魔印记" },
            ],
            draw: [{ type: "flag.set", key: "心魔深种" }],
          },
        ],
      },
      {
        id: "太虚凶兽潮",
        description: "星海裂口紫雷翻滚，一头太古赤雷凶兽咆哮而出，仅凭余波便将方圆百里化作雷域。",
        chainSchedule: "独立事件（无上下游链调度；元婴中期档位 realmIndex=14）",
        realmIndex: 14,
        conditions: [],
        weight: 10,
        cooldown: 12,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "太虚赤雷凶兽",
            victory: [
              { type: "cultivation.add", amount: 420 },
              { type: "resource.change", resource: "声望", amount: 30 },
              { type: "inventory.add_item", itemId: "万年龙血草", amount: 1 },
              { type: "inventory.add_item", itemId: "元婴妖魄", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "魔渊真君投影",
        description: "九幽黑潮倒卷天幕，一尊魔渊真君投影携灭世威压降临，令方圆千里修士噤若寒蝉。",
        chainSchedule: "【魔渊天魔链 · 高潮】上游：无 ｜ 本节点：胜置「斩灭魔影」，平局置「败战道伤」 ｜ 下游：虚空裂隙 / 重伤败亡",
        realmIndex: 16,
        conditions: [],
        weight: 10,
        cooldown: 12,
        effects: [
          {
            type: "battle.encounter",
            enemyId: "魔渊真君投影",
            victory: [
              { type: "cultivation.add", amount: 800 },
              { type: "resource.change", resource: "声望", amount: 50 },
              { type: "inventory.add_item", itemId: "化婴天元丹", amount: 1 },
              { type: "flag.set", key: "斩灭魔影" },
            ],
            draw: [{ type: "flag.set", key: "败战道伤" }],
          },
        ],
      },
    ],
  },
  {
    id: "季恢复",
    order: 50,
    conditions: [{ type: "life.alive" }],
    selection: { draws: 1, triggerChance: 0.75, replacement: false },
    events: [
      {
        id: "静养生息",
        description: "本季无惊无险，你在静室盘膝吐纳调息，缓缓平复损耗的气血与真气。",
        chainSchedule: "独立事件（无上下游链调度；季恢复常驻兜底）",
        conditions: [],
        weight: 1,
        effects: [
          { type: "resource.restore_percent", resource: "气血", ratio: 0.1 },
          { type: "resource.restore_percent", resource: "真气", ratio: 0.2 },
        ],
      },
      {
        id: "灵泉沐浴",
        description: "偶遇山谷中一处温热灵泉，雾气氤氲之间舒筋活络，周身疲惫尽数化散。",
        chainSchedule: "独立事件（无上下游链调度）",
        conditions: [],
        cooldown: 6,
        weight: 2,
        effects: [
          { type: "resource.restore_percent", resource: "气血", ratio: 0.4 },
          { type: "resource.restore_percent", resource: "真气", ratio: 0.4 },
          { type: "resource.change", resource: "声望", amount: 2 },
        ],
      },
      {
        id: "药堂赠丹",
        description: "药堂执事念你平日通晓药理又勤勉守信，临别悄悄塞来一瓶温养丹药。",
        chainSchedule: "【寒毒与医修链 · 出口】上游：丹铺学徒 ｜ 本节点：读「习得药理」 ｜ 下游：无",
        conditions: [{ type: "flag.exists", key: "习得药理" }],
        cooldown: 6,
        weight: 3,
        effects: [
          { type: "resource.restore_percent", resource: "气血", ratio: 0.35 },
          { type: "resource.restore_percent", resource: "真气", ratio: 0.35 },
          { type: "inventory.add_item", itemId: "回春散", amount: 1 },
        ],
      },
      {
        id: "灵泉驱毒",
        description: "借着地脉阳泉的热力冲刷经脉，潜伏已久的丝丝寒毒随白雾不断逼出体外。",
        chainSchedule: "【寒毒与医修链 · 解毒出口】上游：寒潭采莲 ｜ 本节点：读并清除「寒毒入髓」 ｜ 下游：缓解血枯神散威胁",
        conditions: [{ type: "flag.exists", key: "寒毒入髓" }],
        cooldown: 4,
        weight: 6,
        effects: [
          { type: "resource.restore_percent", resource: "气血", ratio: 0.3 },
          { type: "resource.restore_percent", resource: "真气", ratio: 0.3 },
          { type: "flag.unset", key: "寒毒入髓" },
        ],
      },
      {
        id: "问心静坐",
        description: "你依茶肆听来的阵理在静室勾勒避雷阵纹，神思澄明间连心底阴霾也被一并拂净。",
        chainSchedule: "【天劫与心魔链 · 缓冲出口】上游：茶肆论道 ｜ 本节点：读「听闻雷阵秘法」，置「避雷法阵」，清「心魔深种」 ｜ 下游：天雷劫陨 / 雷池淬体",
        conditions: [{ type: "flag.exists", key: "听闻雷阵秘法" }],
        cooldown: 5,
        weight: 3,
        effects: [
          { type: "resource.restore_percent", resource: "气血", ratio: 0.25 },
          { type: "resource.restore_percent", resource: "真气", ratio: 0.5 },
          { type: "flag.set", key: "避雷法阵" },
          { type: "flag.unset", key: "心魔深种" },
        ],
      },
    ],
  },
  {
    id: "修炼",
    order: 20,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "老道传法",
        description: "旧日结缘的云游老道如约寻至，指尖点向你眉心，依你天生灵根亲传入门心法。",
        chainSchedule: "【云游老道链 · 终点】上游：云游老道 ｜ 本节点：读 event.occurred「云游老道」并授予主灵根基础功法 ｜ 下游：解锁演武入门与潜心修炼",
        conditions: [
          { type: "event.occurred", eventId: "云游老道" },
          { type: "technique.none" },
        ],
        maxOccurrences: 1,
        weight: 100,
        outcomes: [
          {
            id: "得授青木引气诀",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "technique.learn", techniqueId: "青木引气诀" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授赤炎吐纳法",
            conditions: [{ type: "innate.main_root_is", element: "火" }],
            effects: [
              { type: "technique.learn", techniqueId: "赤炎吐纳法" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授厚土培元功",
            conditions: [{ type: "innate.main_root_is", element: "土" }],
            effects: [
              { type: "technique.learn", techniqueId: "厚土培元功" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授白帝纳气诀",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "technique.learn", techniqueId: "白帝纳气诀" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "得授玄水周天法",
            conditions: [],
            effects: [
              { type: "technique.learn", techniqueId: "玄水周天法" },
              { type: "cultivation.add", amount: 20 },
            ],
          },
        ],
      },
      {
        id: "演武入门",
        description: "既得主修心法引气入体，你便依自身灵根禀赋择一柄称手入门兵器，并习一门无属性兵器招式与一门本命五行法术初窥搏杀门径。",
        chainSchedule: "独立事件（无上下游链调度；主修功法习得后必触发一次，按主灵根配发入门兵器、兵器武技与对应五行武技）",
        conditions: [{ type: "technique.active" }],
        maxOccurrences: 1,
        weight: 100,
        outcomes: [
          {
            id: "金灵演剑",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "inventory.equip_item", itemId: "青钢灵剑" },
              { type: "technique.learn_art", artId: "青锋三叠" },
              { type: "technique.learn_art", artId: "庚金指风" },
              { type: "technique.equip_arts", artIds: ["青锋三叠", "庚金指风"] },
            ],
          },
          {
            id: "火灵演刀",
            conditions: [{ type: "innate.main_root_is", element: "火" }],
            effects: [
              { type: "inventory.add_item", itemId: "百炼环首刀", amount: 1 },
              { type: "inventory.equip_item", itemId: "百炼环首刀" },
              { type: "technique.learn_art", artId: "断金劈" },
              { type: "technique.learn_art", artId: "炎弹连珠" },
              { type: "technique.equip_arts", artIds: ["断金劈", "炎弹连珠"] },
            ],
          },
          {
            id: "土灵演锤",
            conditions: [{ type: "innate.main_root_is", element: "土" }],
            effects: [
              { type: "inventory.add_item", itemId: "熟铜八棱锤", amount: 1 },
              { type: "inventory.equip_item", itemId: "熟铜八棱锤" },
              { type: "technique.learn_art", artId: "撼山重锤" },
              { type: "technique.learn_art", artId: "飞沙走石诀" },
              { type: "technique.equip_arts", artIds: ["撼山重锤", "飞沙走石诀"] },
            ],
          },
          {
            id: "木灵演鼎",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "inventory.add_item", itemId: "青铜药王鼎", amount: 1 },
              { type: "inventory.equip_item", itemId: "青铜药王鼎" },
              { type: "technique.learn_art", artId: "古鼎镇岳撞" },
              { type: "technique.learn_art", artId: "缠绕术" },
              { type: "technique.equip_arts", artIds: ["古鼎镇岳撞", "缠绕术"] },
            ],
          },
          {
            id: "水灵演鞭",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "乌梢软鳞鞭", amount: 1 },
              { type: "inventory.equip_item", itemId: "乌梢软鳞鞭" },
              { type: "technique.learn_art", artId: "灵蛇缠腕鞭" },
              { type: "technique.learn_art", artId: "玄冰凝针术" },
              { type: "technique.equip_arts", artIds: ["灵蛇缠腕鞭", "玄冰凝针术"] },
            ],
          },
        ],
      },
      {
        id: "潜心修炼",
        description: "窗外风声渐寂，你闭关数日引导周天灵气归海，进境全凭当下心神定力。",
        chainSchedule: "【剑冢链 · 联动增益】上游：剑意共鸣 ｜ 本节点：可选读「剑心通明」触发高额入定收益 ｜ 下游：无",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "technique.active" },
        ],
        weight: 80,
        outcomes: [
          {
            id: "剑意入定",
            conditions: [{ type: "flag.exists", key: "剑心通明" }],
            effects: [
              { type: "cultivation.add", amount: 22 },
              { type: "resource.change", resource: "真气", amount: 10 },
            ],
          },
          {
            id: "天人合一",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 24 },
              { type: "resource.change", resource: "声望", amount: 2 },
            ],
          },
          {
            id: "心无旁骛",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [{ type: "cultivation.add", amount: 14 }],
          },
          {
            id: "心神不宁",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 6 }],
          },
        ],
      },
      {
        id: "偶有所悟",
        description: "观檐角露珠坠落激起涟漪，灵台刹那豁然开朗，多年滞涩的经络似被一语点透。",
        chainSchedule: "独立事件（无上下游链调度；冷却 3 季，先验年龄与功法再掷智力）",
        conditions: [
          { type: "age.at_least", value: 10 },
          { type: "technique.active" },
          {
            type: "attribute.at_least",
            attribute: "intelligence",
            value: 10,
            disturbanceRate: 0.15,
          },
        ],
        cooldown: 3,
        weight: 20,
        effects: [{ type: "cultivation.add", amount: 20 }],
      },
      {
        id: "同道指点",
        description: "声名初显后常有修士登门拜访，二人于石桌旁论道印证，各有所获。",
        chainSchedule: "【同道知己链 · 入口】上游：声望≥50 ｜ 本节点：可选读「故人相约」，置「结识同道」 ｜ 下游：故人书信 / 知己赠宝",
        conditions: [{ type: "resource.at_least", resource: "声望", value: 50 }],
        cooldown: 3,
        weight: 30,
        outcomes: [
          {
            id: "故人深谈",
            conditions: [{ type: "flag.exists", key: "故人相约" }],
            effects: [
              { type: "cultivation.add", amount: 26 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "灵石换经",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: 30 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -15 },
              { type: "cultivation.add", amount: 24 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "高士点拨",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 18 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "切磋印证",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 12 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
        ],
      },
      {
        id: "仙师考校",
        description: "仙盟执事按期巡查在册客卿功课，当堂考问吐纳法理与古今典故。",
        chainSchedule: "【仙盟进阶链 · 中段】上游：仙盟客卿 ｜ 本节点：读「仙盟登记」、可选读「通晓古文」，置「获准大比」 ｜ 下游：外门大比",
        conditions: [{ type: "flag.exists", key: "仙盟登记" }],
        cooldown: 6,
        weight: 35,
        outcomes: [
          {
            id: "甲等魁首",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 38 },
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "resource.change", resource: "灵石", amount: 20 },
              { type: "flag.set", key: "获准大比" },
            ],
          },
          {
            id: "通古博今",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "cultivation.add", amount: 30 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "flag.set", key: "获准大比" },
            ],
          },
          {
            id: "考校过关",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 24 },
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "flag.set", key: "获准大比" },
            ],
          },
          {
            id: "勉强及格",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 6 },
              { type: "resource.change", resource: "声望", amount: -2 },
            ],
          },
        ],
      },
      {
        id: "剑意共鸣",
        description: "怀中飞剑与当年剑冢余韵骤然鸣响，锐利剑气席卷经脉，逼你在悟与伤间抉择。",
        chainSchedule: "【剑冢与心魔链 · 中段】上游：剑冢得承 ｜ 本节点：读「剑冢悟剑」、可选读「习得药理」，置「剑心通明」或「剑魔反噬伏笔」 ｜ 下游：剑魔反噬 / 潜心修炼 / 终局护身",
        conditions: [{ type: "flag.exists", key: "剑冢悟剑" }],
        cooldown: 14,
        weight: 18,
        outcomes: [
          {
            id: "剑意化境",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 52 },
              { type: "technique.learn_art", artId: "御剑术" },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "flag.set", key: "剑心通明" },
            ],
          },
          {
            id: "剑心通明",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 9, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 36 },
              { type: "technique.learn_art", artId: "御剑术" },
              { type: "flag.set", key: "剑心通明" },
            ],
          },
          {
            id: "借药稳脉",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "气血", amount: -8, shieldable: true },
            ],
          },
          {
            id: "剑意反冲",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -18, shieldable: true },
              { type: "flag.set", key: "剑魔反噬伏笔" },
            ],
          },
        ],
      },
      {
        id: "强行冲关",
        description: "苦修至瓶颈久攻不下，你一咬牙催动全部真气撞向关隘，屋外乌云隐隐聚拢。",
        chainSchedule: "【心魔与避雷链 · 风险节点】上游：筑基及以上且真气≥30 ｜ 本节点：可选读「避雷法阵」，失败置「心魔深种」 ｜ 下游：心魔噬体",
        conditions: [
          { type: "realm.at_least", stage: "筑基", phase: "初期" },
          { type: "resource.at_least", resource: "真气", value: 30 },
        ],
        cooldown: 14,
        weight: 8,
        outcomes: [
          {
            id: "阵法护关",
            conditions: [{ type: "flag.exists", key: "避雷法阵" }],
            effects: [
              { type: "cultivation.add", amount: 80 },
              { type: "resource.change", resource: "真气", amount: -20 },
              { type: "flag.unset", key: "避雷法阵" },
            ],
          },
          {
            id: "强冲有成",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 8, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 55 },
              { type: "resource.change", resource: "真气", amount: -25 },
            ],
          },
          {
            id: "气息紊乱",
            conditions: [{ type: "resource.at_least", resource: "气血", value: 120 }],
            effects: [
              { type: "resource.change", resource: "气血", amount: -35, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -20 },
              { type: "flag.set", key: "心魔深种" },
            ],
          },
          {
            id: "引动天雷",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -45, shieldable: true },
              { type: "flag.set", key: "心魔深种" },
            ],
          },
        ],
      },
      {
        id: "紫府悟道碑",
        description: "依循古墟星图指引寻得一座紫府残碑，碑面刻满灼灼燃烧的炎纹道印。",
        chainSchedule: "【星图古墟链 · 终点】上游：古墟星图 ｜ 本节点：读「星图解译」、可选读「剑心通明」，置「领悟太虚真意」 ｜ 下游：虚空裂隙",
        conditions: [{ type: "flag.exists", key: "星图解译" }],
        maxOccurrences: 1,
        weight: 45,
        outcomes: [
          {
            id: "碑文全解",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 120 },
              { type: "technique.learn_art", artId: "烈焰焚空" },
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "flag.set", key: "领悟太虚真意" },
            ],
          },
          {
            id: "焚空真意",
            conditions: [{ type: "flag.exists", key: "剑心通明" }],
            effects: [
              { type: "cultivation.add", amount: 100 },
              { type: "technique.learn_art", artId: "烈焰焚空" },
              { type: "flag.set", key: "领悟太虚真意" },
            ],
          },
          {
            id: "初窥碑意",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 85 },
              { type: "technique.learn_art", artId: "烈焰焚空" },
              { type: "flag.set", key: "领悟太虚真意" },
            ],
          },
        ],
      },
      {
        id: "太虚悟道",
        description: "金丹澄澈之后神魂偶触虚空涟漪，浩瀚道韵涌入眉心，宛若立于星河尽头。",
        chainSchedule: "【高阶悟道与心魔链 · 交叉】上游：金丹及以上 ｜ 本节点：可选读「清心道印」，可置「清心道印」 ｜ 下游：心魔噬体 / 天雷劫陨 / 剑魔反噬 / 前辈坐化洞府",
        conditions: [{ type: "realm.at_least", stage: "金丹", phase: "初期" }],
        cooldown: 12,
        weight: 30,
        outcomes: [
          {
            id: "太虚极境",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 15, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 220 },
              { type: "resource.change", resource: "声望", amount: 24 },
              { type: "technique.learn_art", artId: "太虚剑气" },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "悟得太虚",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 140 },
              { type: "resource.change", resource: "声望", amount: 15 },
              { type: "technique.learn_art", artId: "太虚剑气" },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "道心稳固",
            conditions: [{ type: "flag.exists", key: "清心道印" }],
            effects: [
              { type: "cultivation.add", amount: 65 },
              { type: "resource.change", resource: "真气", amount: 30 },
            ],
          },
          {
            id: "道韵迷障",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -30, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -40 },
            ],
          },
        ],
      },
      {
        id: "小境界突破",
        description: "丹田灵机圆融饱满，瓶颈隐隐松动，你闭目凝神引动周身灵气，尝试叩开下一重小境界关隘。",
        chainSchedule: "独立核心突破事件（满足同大境界小阶段修为阈值即入修炼池；由功法品级/世界修炼参数/修为比值/灵气亲和/先天五维 5 因子综合鉴定 4 分支）",
        conditions: [{ type: "breakthrough.ready", kind: "phase" }],
        weight: 120,
        cooldown: 1,
        outcomeResolution: "phase_breakthrough_appraisal",
        outcomes: [
          {
            id: "破境大成",
            conditions: [],
            effects: [
              { type: "cultivation.advance_phase" },
              { type: "cultivation.add", amount: 18 },
              { type: "resource.restore_percent", resource: "真气", ratio: 0.25 },
            ],
          },
          {
            id: "顺遂破境",
            conditions: [],
            effects: [
              { type: "cultivation.advance_phase" },
              { type: "resource.restore_percent", resource: "真气", ratio: 0.1 },
            ],
          },
          {
            id: "勉强冲关",
            conditions: [],
            effects: [
              { type: "cultivation.advance_phase" },
              { type: "resource.change", resource: "气血", amount: -12, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -10 },
            ],
          },
          {
            id: "冲关受阻",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -15, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -12 },
            ],
          },
        ],
      },
      {
        id: "寿尽渡劫",
        description: "大限将至，气血渐衰，你知再无退路，唯有于残年之际强行引动天劫、直面雷劫化形以求破境续命！",
        chainSchedule: "独立核心大境界渡劫事件（满足跨大境界突破条件且剩余寿元不足3年入池；剩余寿元越少权重越高，倒数第二个季必触发，强制进入雷劫化形战斗）",
        conditions: [
          { type: "breakthrough.ready", kind: "stage" },
          { type: "life.remaining_years_under", years: 3 },
        ],
        weight: 60,
        lifespanUrgency: {
          windowSeasons: 12,
          guaranteedAtOrBelowSeasons: 2,
          maxWeightMultiplier: 12,
        },
        effects: [{ type: "cultivation.major_breakthrough" }],
      },
      {
        id: "炉火炼丹悟",
        description: "静坐丹炉前凝神观火，药香随灵气起伏变化，你忽觉丹道火候与周天吐纳原是一脉相通。",
        chainSchedule: "【丹器联动链 · 修炼】上游：炼气及以上 ｜ 本节点：可选读「习得药理」，奖励新丹药与修为 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        cooldown: 8,
        weight: 22,
        outcomes: [
          {
            id: "丹火通灵",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "cultivation.add", amount: 36 },
              { type: "inventory.add_item", itemId: "铸脉灵丹", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 6 },
            ],
          },
          {
            id: "巧悟控火",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 24 },
              { type: "inventory.add_item", itemId: "凝神散", amount: 1 },
            ],
          },
          {
            id: "温火凝露",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 18 },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
            ],
          },
          {
            id: "略有所得",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 12 },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "淬器融灵术",
        description: "你借微弱真火反复锤炼废铁与赤铜，感知灵纹在器坯之中流转归位，对器道多了一层体悟。",
        chainSchedule: "【炼器匠师链 · 起点】上游：炼气及以上 ｜ 本节点：置「匠师结缘」，奖励炼器通货 ｜ 下游：游方铸器师 / 上古器冢遗",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        cooldown: 8,
        weight: 22,
        outcomes: [
          {
            id: "金纹初成",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "cultivation.add", amount: 26 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 2 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
              { type: "flag.set", key: "匠师结缘" },
            ],
          },
          {
            id: "火候精纯",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 20 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 2 },
              { type: "flag.set", key: "匠师结缘" },
            ],
          },
          {
            id: "稳步淬炼",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 15 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 1 },
              { type: "flag.set", key: "匠师结缘" },
            ],
          },
          {
            id: "略损真气",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 10 },
              { type: "resource.change", resource: "真气", amount: -8 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "宗门传功堂",
        description: "传功堂钟声三响，座中长老演说周天行气诀窍，台下众弟子肃然凝神细听。",
        chainSchedule: "【宗门历练链 · 修炼】上游：已加入宗门且有主修功法 ｜ 本节点：读 sect.joined，增加宗门贡献与修为 ｜ 下游：无",
        conditions: [
          { type: "sect.joined" },
          { type: "technique.active" },
        ],
        cooldown: 6,
        weight: 30,
        outcomes: [
          {
            id: "长老点名",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 42 },
              { type: "sect.add_contribution", amount: 40 },
              { type: "resource.change", resource: "声望", amount: 6 },
            ],
          },
          {
            id: "勤勉悟法",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 30 },
              { type: "sect.add_contribution", amount: 25 },
            ],
          },
          {
            id: "同门切磋",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 24 },
              { type: "sect.add_contribution", amount: 20 },
              { type: "resource.change", resource: "声望", amount: 4 },
            ],
          },
          {
            id: "旁听记录",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "sect.add_contribution", amount: 12 },
            ],
          },
        ],
      },
      {
        id: "试炼塔悟壁",
        description: "你再临试炼塔前静观塔壁镌刻的古朴剑痕与道纹，曾踏过的层数越高，越能感应碑中余韵。",
        chainSchedule: "【试炼塔参悟链 · 修炼】上游：试炼塔最高通关≥3层 ｜ 本节点：读 pagoda.at_least，奖励修为与稀有炼器通货 ｜ 下游：无",
        conditions: [{ type: "pagoda.at_least", floor: 3 }],
        cooldown: 8,
        weight: 28,
        outcomes: [
          {
            id: "高层印心",
            conditions: [{ type: "pagoda.at_least", floor: 18 }],
            effects: [
              { type: "cultivation.add", amount: 120 },
              { type: "forging.add_currency", currencyId: "崇高灵粹", amount: 1 },
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
            ],
          },
          {
            id: "中层悟道",
            conditions: [{ type: "pagoda.at_least", floor: 9 }],
            effects: [
              { type: "cultivation.add", amount: 70 },
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 8 },
            ],
          },
          {
            id: "残纹启智",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 42 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 2 },
            ],
          },
          {
            id: "观摩碑影",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 25 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "心魔幻境试",
        description: "入定之际神识骤然沉入灰雾幻境，往昔执念化作重重低语，唯守本心方能破障而出。",
        chainSchedule: "【心魔试炼链 · 修炼】上游：筑基及以上 ｜ 本节点：可选读「清心道印」，胜得丹药败置「心魔深种」 ｜ 下游：心魔噬体",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        cooldown: 12,
        weight: 18,
        outcomes: [
          {
            id: "道印澄明",
            conditions: [{ type: "flag.exists", key: "清心道印" }],
            effects: [
              { type: "cultivation.add", amount: 95 },
              { type: "inventory.add_item", itemId: "冰心辟魔丹", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 10 },
            ],
          },
          {
            id: "斩念破障",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 72 },
              { type: "inventory.add_item", itemId: "冰心辟魔丹", amount: 1 },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "凝神退守",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 38 },
              { type: "resource.change", resource: "真气", amount: -16 },
            ],
          },
          {
            id: "心神受创",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -24, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -20 },
              { type: "flag.set", key: "心魔深种" },
            ],
          },
        ],
      },
      {
        id: "星穹观大道",
        description: "夜幕低垂万星明灭，你于绝峰之上仰观周天星轨运行，隐隐触摸到高阶修行的法则脉络。",
        chainSchedule: "【星穹悟道链 · 修炼】上游：金丹及以上 ｜ 本节点：可选读「领悟太虚真意」，奖励星砂/仙丹与崇高灵粹 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "金丹", phase: "初期" }],
        cooldown: 14,
        weight: 20,
        outcomes: [
          {
            id: "太虚星契",
            conditions: [{ type: "flag.exists", key: "领悟太虚真意" }],
            effects: [
              { type: "cultivation.add", amount: 260 },
              { type: "inventory.add_item", itemId: "九天星砂", amount: 1 },
              { type: "forging.add_currency", currencyId: "崇高灵粹", amount: 1 },
            ],
          },
          {
            id: "星辉洗神",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 180 },
              { type: "inventory.add_item", itemId: "紫霄金丹", amount: 1 },
            ],
          },
          {
            id: "引星淬元",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 135 },
              { type: "inventory.add_item", itemId: "九天星砂", amount: 1 },
            ],
          },
          {
            id: "观星小憩",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 90 },
              { type: "resource.change", resource: "真气", amount: 35 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "日常",
    order: 30,
    conditions: [],
    selection: { draws: 1, triggerChance: 1, replacement: false },
    events: [
      {
        id: "平淡的一天",
        description: "山中岁月不记年，你照常挑水扫阶、打坐观云，平安度过了寻常的一季。",
        chainSchedule: "独立事件（无上下游链调度；日常池兜底事件）",
        conditions: [],
        weight: 70,
        effects: [],
      },
      {
        id: "杂役磨砺",
        description: "执事分派下搬运矿石与劈柴的重活，汗水浸透青衫，倒也能换些碎灵石贴补修行。",
        chainSchedule: "独立事件（无上下游链调度；保留经典日常资源起点）",
        conditions: [],
        weight: 30,
        outcomes: [
          {
            id: "身强体壮",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 6 },
              { type: "resource.change", resource: "灵石", amount: 7 },
              { type: "resource.change", resource: "气血", amount: -2 },
            ],
          },
          {
            id: "坚持磨炼",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 3 },
              { type: "resource.change", resource: "灵石", amount: 4 },
              { type: "resource.change", resource: "气血", amount: -4 },
            ],
          },
          {
            id: "巧借灵力",
            conditions: [{ type: "technique.active" }],
            effects: [
              { type: "cultivation.add", amount: 2 },
              { type: "resource.change", resource: "灵石", amount: 5 },
              { type: "resource.change", resource: "真气", amount: -3 },
            ],
          },
          {
            id: "勉强完成",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 2 },
              { type: "resource.change", resource: "气血", amount: -6 },
            ],
          },
        ],
      },
      {
        id: "坊市购药",
        description: "坊市药香浮动，摊主摆出数瓶色泽不一的丹药，你掂量着灵石袋准备采购一番。",
        chainSchedule: "【寒毒与医修链 · 联动】上游：主修功法且灵石≥20 ｜ 本节点：可选读「习得药理」 ｜ 下游：无",
        conditions: [
          { type: "technique.active" },
          { type: "resource.at_least", resource: "灵石", value: 20 },
        ],
        cooldown: 3,
        weight: 40,
        outcomes: [
          {
            id: "药理辨真",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -16 },
              { type: "cultivation.add", amount: 22 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
            ],
          },
          {
            id: "阔绰扫货",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: 60 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -35 },
              { type: "cultivation.add", amount: 30 },
              { type: "inventory.add_item", itemId: "回春散", amount: 2 },
            ],
          },
          {
            id: "寻常购药",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -20 },
              { type: "cultivation.add", amount: 15 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
            ],
          },
          {
            id: "高价购残丹",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -20 },
              { type: "cultivation.add", amount: 8 },
            ],
          },
        ],
      },
      {
        id: "坊市拾遗",
        description: "石板街角杂物堆积如山，你眼角瞥见几件沾泥的旧器皿与刻纹玉片。",
        chainSchedule: "【黑市链 · 起点】上游：无 ｜ 本节点：可选读「通晓古文」，置「黑市令牌」 ｜ 下游：坊市黑市",
        conditions: [],
        cooldown: 8,
        weight: 20,
        outcomes: [
          {
            id: "古文识宝",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 20 },
              { type: "cultivation.add", amount: 10 },
              { type: "flag.set", key: "黑市令牌" },
            ],
          },
          {
            id: "拾得古玉",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 12 },
              { type: "flag.set", key: "黑市令牌" },
            ],
          },
          {
            id: "淘得灵药",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 6 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
            ],
          },
          {
            id: "寻常杂物",
            conditions: [],
            effects: [{ type: "resource.change", resource: "灵石", amount: 3 }],
          },
        ],
      },
      {
        id: "丹铺学徒",
        description: "丹铺掌柜缺人看火分药，你挽袖站在紫铜炉旁学习控火与辩药之术。",
        chainSchedule: "【寒毒与医修链 · 起点】上游：无 ｜ 本节点：成丹置「习得药理」 ｜ 下游：医修施针 / 药堂赠丹 / 重伤败亡 / 坊市购药",
        conditions: [],
        cooldown: 6,
        weight: 22,
        outcomes: [
          {
            id: "丹成上品",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 16 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "flag.set", key: "习得药理" },
            ],
          },
          {
            id: "初成丹药",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 8 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "flag.set", key: "习得药理" },
            ],
          },
          {
            id: "帮工打下手",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 6 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 1 },
            ],
          },
          {
            id: "不慎炸炉",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -6, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -4 },
            ],
          },
        ],
      },
      {
        id: "仙盟客卿",
        description: "踏入炼气期后，仙盟巡使递来一纸招揽名帖，邀你在册登记成为一方客卿。",
        chainSchedule: "【仙盟进阶链 · 起点】上游：炼气及以上 ｜ 本节点：置「仙盟登记」 ｜ 下游：仙师考校 / 宗门悬赏 / 破译邪修密信 / 萍水相逢 / 灵石矿脉",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        maxOccurrences: 1,
        weight: 28,
        outcomes: [
          {
            id: "名声显赫入盟",
            conditions: [{ type: "resource.at_least", resource: "声望", value: 40 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 30 },
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.set", key: "仙盟登记" },
            ],
          },
          {
            id: "筑基特聘客卿",
            conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 45 },
              { type: "resource.change", resource: "声望", amount: 15 },
              { type: "flag.set", key: "仙盟登记" },
            ],
          },
          {
            id: "正式登记入盟",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 15 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "仙盟登记" },
            ],
          },
        ],
      },
      {
        id: "寒毒发作",
        description: "夜半霜风过境，骨髓里蛰伏的寒毒突然翻涌，令你牙关打颤冷汗涔涔。",
        chainSchedule: "【寒毒与医修链 · 中段】上游：寒潭采莲 ｜ 本节点：读「寒毒入髓」、可选读「习得药理」 ｜ 下游：血枯神散 / 灵泉驱毒 / 医修施针",
        conditions: [{ type: "flag.exists", key: "寒毒入髓" }],
        cooldown: 3,
        weight: 55,
        outcomes: [
          {
            id: "药理自抑",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "resource.change", resource: "气血", amount: -10, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -4 },
            ],
          },
          {
            id: "真气硬压",
            conditions: [{ type: "resource.at_least", resource: "真气", value: 40 }],
            effects: [
              { type: "resource.change", resource: "真气", amount: -25 },
              { type: "resource.change", resource: "气血", amount: -12, shieldable: true },
            ],
          },
          {
            id: "寒毒蚀骨",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -28, shieldable: true },
              { type: "resource.change", resource: "真气", amount: -10 },
            ],
          },
        ],
      },
      {
        id: "宗门悬赏",
        description: "执事堂悬赏榜前人声鼎沸，你出示巡山伏妖的凭证，静候赏格核算。",
        chainSchedule: "【宗门悬赏链 · 出口】上游：巡山伏妖 ｜ 本节点：读并清「巡山立功」、可选读「血煞伏诛」「仙盟登记」 ｜ 下游：无",
        conditions: [{ type: "flag.exists", key: "巡山立功" }],
        cooldown: 6,
        weight: 35,
        outcomes: [
          {
            id: "连斩大功",
            conditions: [{ type: "flag.exists", key: "血煞伏诛" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 18 },
              { type: "resource.change", resource: "灵石", amount: 45 },
              { type: "inventory.add_item", itemId: "筑基培元丹", amount: 1 },
              { type: "flag.unset", key: "巡山立功" },
            ],
          },
          {
            id: "仙盟双赏",
            conditions: [{ type: "flag.exists", key: "仙盟登记" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "resource.change", resource: "灵石", amount: 34 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.unset", key: "巡山立功" },
            ],
          },
          {
            id: "口才讨赏",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "resource.change", resource: "灵石", amount: 28 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "flag.unset", key: "巡山立功" },
            ],
          },
          {
            id: "按例领赏",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "resource.change", resource: "灵石", amount: 22 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.unset", key: "巡山立功" },
            ],
          },
        ],
      },
      {
        id: "故人书信",
        description: "一只纸鹤穿过山雾落于案头，展信正是旧友寄来的近况与修行心得。",
        chainSchedule: "【同道知己链 · 中段】上游：萍水相逢 / 同道指点 ｜ 本节点：读「结识同道」、可选读「生死之交」，置「故人相约」 ｜ 下游：同道指点 / 知己赠宝",
        conditions: [{ type: "flag.exists", key: "结识同道" }],
        cooldown: 8,
        weight: 30,
        outcomes: [
          {
            id: "生死托付",
            conditions: [{ type: "flag.exists", key: "生死之交" }],
            effects: [
              { type: "cultivation.add", amount: 22 },
              { type: "resource.change", resource: "灵石", amount: 20 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "flag.set", key: "故人相约" },
            ],
          },
          {
            id: "寄赠丹药",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 14 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "flag.set", key: "故人相约" },
            ],
          },
          {
            id: "论道切磋",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "故人相约" },
            ],
          },
          {
            id: "寻常问候",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 10 },
              { type: "resource.change", resource: "声望", amount: 5 },
              { type: "flag.set", key: "故人相约" },
            ],
          },
        ],
      },
      {
        id: "茶肆论道",
        description: "坊市二楼茶烟袅袅，三五散修围坐品茗，言语间不时飘出阵法与秘闻。",
        chainSchedule: "【天劫与避雷链 · 起点】上游：无 ｜ 本节点：可选读「血煞宿敌」，投缘置「听闻雷阵秘法」 ｜ 下游：问心静坐",
        conditions: [],
        cooldown: 8,
        weight: 20,
        outcomes: [
          {
            id: "偶遇阵师",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "resource.change", resource: "真气", amount: 12 },
              { type: "flag.set", key: "听闻雷阵秘法" },
              { type: "flag.set", key: "避雷法阵" },
            ],
          },
          {
            id: "投缘畅谈",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 5 },
              { type: "resource.change", resource: "真气", amount: 6 },
              { type: "flag.set", key: "听闻雷阵秘法" },
            ],
          },
          {
            id: "暗闻邪修踪",
            conditions: [{ type: "flag.exists", key: "血煞宿敌" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "resource.change", resource: "灵石", amount: 14 },
            ],
          },
          {
            id: "泛泛闲谈",
            conditions: [],
            effects: [{ type: "resource.change", resource: "真气", amount: 3 }],
          },
        ],
      },
      {
        id: "乡民感恩",
        description: "昔日受救护的村民结伴登门道谢，篮中装满采自深山的灵草与干粮。",
        chainSchedule: "【侠义链 · 出口】上游：荒村恶匪 ｜ 本节点：读并清「除匪安民」 ｜ 下游：无",
        conditions: [{ type: "flag.exists", key: "除匪安民" }],
        cooldown: 8,
        weight: 40,
        outcomes: [
          {
            id: "乡绅重谢",
            conditions: [{ type: "resource.at_least", resource: "声望", value: 40 }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "resource.change", resource: "灵石", amount: 28 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 2 },
              { type: "flag.unset", key: "除匪安民" },
            ],
          },
          {
            id: "义士留名",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "resource.change", resource: "灵石", amount: 15 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "flag.unset", key: "除匪安民" },
            ],
          },
          {
            id: "粗茶薄礼",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "resource.change", resource: "灵石", amount: 10 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "flag.unset", key: "除匪安民" },
            ],
          },
        ],
      },
      {
        id: "抄录古籍",
        description: "藏经阁灰尘飘扬，你伏案临摹发黄竹简上的篆纹，墨香中隐约藏着古老秘辛。",
        chainSchedule: "【星图古墟链 · 起点】上游：年龄≥8 ｜ 本节点：智检通过置「通晓古文」 ｜ 下游：古墟星图 / 荒冢残碑 / 古迹奇遇 / 破译邪修密信 / 仙师考校 / 前辈坐化洞府",
        conditions: [{ type: "age.at_least", value: 8 }],
        cooldown: 6,
        weight: 24,
        outcomes: [
          {
            id: "破译秘卷",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "灵石", amount: 12 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "通晓古文" },
            ],
          },
          {
            id: "有所斩获",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 9 },
              { type: "resource.change", resource: "灵石", amount: 6 },
              { type: "flag.set", key: "通晓古文" },
            ],
          },
          {
            id: "偶得残方",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 8 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
            ],
          },
          {
            id: "枯燥抄写",
            conditions: [],
            effects: [{ type: "resource.change", resource: "灵石", amount: 5 }],
          },
        ],
      },
      {
        id: "灵田除草",
        description: "朝露未散，你踏进泥润的灵田清理杂草与啃噬灵苗的低阶虫兽。",
        chainSchedule: "独立事件（无上下游链调度；筑基及以下常规物资事件）",
        conditions: [{ type: "realm.at_most", stage: "筑基", phase: "大圆满" }],
        cooldown: 4,
        weight: 26,
        outcomes: [
          {
            id: "偶挖灵芝",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 8 },
              { type: "resource.change", resource: "灵石", amount: 10 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
            ],
          },
          {
            id: "木灵亲和",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "cultivation.add", amount: 10 },
              { type: "resource.change", resource: "灵石", amount: 8 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 1 },
            ],
          },
          {
            id: "勤劳得赏",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 5 },
              { type: "resource.change", resource: "灵石", amount: 6 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 1 },
            ],
          },
          {
            id: "勉强完工",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 4 },
              { type: "resource.change", resource: "气血", amount: -3 },
            ],
          },
        ],
      },
      {
        id: "坊市摆摊",
        description: "你在熙攘街口铺开青布摆出富余材料与零碎小物，吆喝声引来不少路过修士。",
        chainSchedule: "【黑市链 · 联动】上游：灵石≥15 ｜ 本节点：可选读「震慑黑市」 ｜ 下游：无",
        conditions: [{ type: "resource.at_least", resource: "灵石", value: 15 }],
        cooldown: 5,
        weight: 22,
        outcomes: [
          {
            id: "黑市客商",
            conditions: [{ type: "flag.exists", key: "震慑黑市" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 30 },
              { type: "resource.change", resource: "声望", amount: 6 },
            ],
          },
          {
            id: "生意兴隆",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 18 },
              { type: "resource.change", resource: "声望", amount: 3 },
            ],
          },
          {
            id: "以物易物",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 8 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
            ],
          },
          {
            id: "勉强回本",
            conditions: [],
            effects: [{ type: "resource.change", resource: "灵石", amount: 4 }],
          },
        ],
      },
      {
        id: "护山巡夜",
        description: "提灯绕护山大阵巡查一整夜，星光洒在松涛阵纹之上，远处不时传来兽吼。",
        chainSchedule: "【剑冢链 · 联动】上游：炼气及以上 ｜ 本节点：可选读「剑心通明」 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        cooldown: 6,
        weight: 24,
        outcomes: [
          {
            id: "截获妖踪",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 12 },
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "resource.change", resource: "真气", amount: -8 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 2 },
            ],
          },
          {
            id: "剑巡震宵小",
            conditions: [{ type: "flag.exists", key: "剑心通明" }],
            effects: [
              { type: "cultivation.add", amount: 14 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
            ],
          },
          {
            id: "恪尽职守",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 8 },
              { type: "resource.change", resource: "声望", amount: 4 },
              { type: "resource.change", resource: "真气", amount: -10 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
            ],
          },
          {
            id: "寒夜疲惫",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 4 },
              { type: "resource.change", resource: "真气", amount: -12 },
            ],
          },
        ],
      },
      {
        id: "宗门执事差",
        description: "清晨你领下执事堂分派的杂务文书，核对账册、巡查灵库与分发月例忙碌一整季。",
        chainSchedule: "【宗门历练链 · 日常】上游：已加入宗门 ｜ 本节点：读 sect.joined，增加宗门贡献与灵石 ｜ 下游：无",
        conditions: [{ type: "sect.joined" }],
        cooldown: 5,
        weight: 30,
        outcomes: [
          {
            id: "条理井然",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 35 },
              { type: "resource.change", resource: "灵石", amount: 22 },
              { type: "inventory.add_item", itemId: "凝神散", amount: 1 },
            ],
          },
          {
            id: "广结善缘",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 28 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "resource.change", resource: "灵石", amount: 15 },
            ],
          },
          {
            id: "勤力办妥",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 22 },
              { type: "resource.change", resource: "灵石", amount: 12 },
            ],
          },
          {
            id: "差事平平",
            conditions: [],
            effects: [
              { type: "sect.add_contribution", amount: 12 },
              { type: "resource.change", resource: "灵石", amount: 8 },
            ],
          },
        ],
      },
      {
        id: "铁匠铺淬火",
        description: "山脚老铁匠的炉火正旺，你帮忙拉动风箱分拣矿砂，汗珠溅在烧红的赤铜上滋滋作响。",
        chainSchedule: "【炼器匠师链 · 日常】上游：无 ｜ 本节点：置「匠师结缘」，奖励赤铜砂/点灵石/洗练砂 ｜ 下游：游方铸器师 / 上古器冢遗",
        conditions: [],
        cooldown: 6,
        weight: 24,
        outcomes: [
          {
            id: "老匠赞许",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 2 },
              { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 10 },
              { type: "flag.set", key: "匠师结缘" },
            ],
          },
          {
            id: "分拣矿砂",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 1 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
              { type: "flag.set", key: "匠师结缘" },
            ],
          },
          {
            id: "微得工钱",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 9, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 8 },
            ],
          },
          {
            id: "烫伤手背",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 5 },
              { type: "resource.change", resource: "气血", amount: -4 },
            ],
          },
        ],
      },
      {
        id: "散修自由市",
        description: "未入宗门束缚倒是自在，你混迹于山野散修的临时互市里，用零碎见闻与各路旅人互通有无。",
        chainSchedule: "【散修历练链 · 日常】上游：尚未加入宗门 ｜ 本节点：读 sect.none，淘得材料/丹药/炼器通货 ｜ 下游：无",
        conditions: [{ type: "sect.none" }],
        cooldown: 6,
        weight: 26,
        outcomes: [
          {
            id: "捡漏灵石",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 14 },
            ],
          },
          {
            id: "换得青藤",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 2 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
          {
            id: "购入散药",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: 12 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -10 },
              { type: "inventory.add_item", itemId: "凝神散", amount: 1 },
              { type: "cultivation.add", amount: 10 },
            ],
          },
          {
            id: "空手闲逛",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 2 },
              { type: "resource.change", resource: "灵石", amount: 4 },
            ],
          },
        ],
      },
      {
        id: "灵兽园杂役",
        description: "你受托照料山坡灵兽圈里的幼兽，喂食灵草梳理羽毛之际，渐渐摸清了灵兽的性情与吐纳韵律。",
        chainSchedule: "【灵兽结缘链 · 起点】上游：年龄≥10 ｜ 本节点：置「通晓御兽」，奖励青木灵藤与回春露 ｜ 下游：青鸾啼竹林 / 玄岩古潭龟 / 赤焰栖火鸦",
        conditions: [{ type: "age.at_least", value: 10 }],
        cooldown: 8,
        weight: 22,
        outcomes: [
          {
            id: "通灵识兽",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 2 },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "通晓御兽" },
            ],
          },
          {
            id: "耐心驯养",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 10 },
              { type: "flag.set", key: "通晓御兽" },
            ],
          },
          {
            id: "清扫兽栏",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 12 },
              { type: "inventory.add_item", itemId: "妖兽皮毛", amount: 1 },
            ],
          },
          {
            id: "被幼兽啄",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 5 },
              { type: "resource.change", resource: "气血", amount: -3 },
            ],
          },
        ],
      },
      {
        id: "试炼碑前论",
        description: "塔外石坪常聚集刚出试炼塔的修士，众人围着排行榜交换破塔心得，你的名号也渐渐有人提起。",
        chainSchedule: "【试炼塔参悟链 · 日常】上游：试炼塔最高通关≥1层 ｜ 本节点：读 pagoda.at_least，奖励淬灵晶/铸脉灵丹/声望 ｜ 下游：无",
        conditions: [{ type: "pagoda.at_least", floor: 1 }],
        cooldown: 6,
        weight: 26,
        outcomes: [
          {
            id: "声振塔坪",
            conditions: [{ type: "pagoda.at_least", floor: 12 }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 2 },
              { type: "inventory.add_item", itemId: "铸脉灵丹", amount: 1 },
            ],
          },
          {
            id: "分享心得",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 8 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 12 },
            ],
          },
          {
            id: "倾听高论",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
          {
            id: "旁观散去",
            conditions: [],
            effects: [{ type: "resource.change", resource: "声望", amount: 3 }],
          },
        ],
      },
      {
        id: "药圃采晨露",
        description: "趁着破晓白雾未散，你提着青玉瓶在药圃间收集凝于灵藤叶尖的晨露，药气沁人心脾。",
        chainSchedule: "【丹器联动链 · 日常】上游：筑基大圆满及以下 ｜ 本节点：可选木灵根加成，收获青木灵藤/回春露/凝神散 ｜ 下游：无",
        conditions: [{ type: "realm.at_most", stage: "筑基", phase: "大圆满" }],
        cooldown: 5,
        weight: 22,
        outcomes: [
          {
            id: "木灵催露",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 2 },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
              { type: "cultivation.add", amount: 12 },
            ],
          },
          {
            id: "满瓶晶露",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
              { type: "inventory.add_item", itemId: "凝神散", amount: 1 },
            ],
          },
          {
            id: "摘得灵藤",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 8 },
            ],
          },
          {
            id: "露水已干",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 4 },
              { type: "resource.change", resource: "真气", amount: 6 },
            ],
          },
        ],
      },
      {
        id: "太虚剑律课",
        description: "剑坪云雾缭绕，太虚剑宗执剑师兄挥袖演练基础剑律，满场青锋共振嗡鸣。",
        chainSchedule: "【宗门专属链 · 日常】上游：当前宗门为太虚剑宗 ｜ 本节点：读 sect.is，奖励宗门贡献与庚金剑魄 ｜ 下游：无",
        conditions: [{ type: "sect.is", sectId: "太虚剑宗" }],
        cooldown: 8,
        weight: 34,
        outcomes: [
          {
            id: "剑意共振",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 45 },
              { type: "cultivation.add", amount: 40 },
              { type: "inventory.add_item", itemId: "庚金剑魄", amount: 1 },
            ],
          },
          {
            id: "庚金锐鸣",
            conditions: [{ type: "innate.main_root_is", element: "金" }],
            effects: [
              { type: "sect.add_contribution", amount: 38 },
              { type: "cultivation.add", amount: 32 },
              { type: "resource.change", resource: "声望", amount: 8 },
            ],
          },
          {
            id: "勤演剑式",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 26 },
              { type: "cultivation.add", amount: 22 },
            ],
          },
          {
            id: "旁观悟锋",
            conditions: [],
            effects: [
              { type: "sect.add_contribution", amount: 15 },
              { type: "cultivation.add", amount: 12 },
            ],
          },
        ],
      },
    ],
  },
  {
    id: "奇遇",
    order: 40,
    conditions: [],
    selection: { draws: 1, triggerChance: 0.2, replacement: false },
    events: [
      {
        id: "云游老道",
        description: "竹林尽头忽现一位衣衫褴褛的云游老道，笑着端详你半晌，拂袖记下了你的气机。",
        chainSchedule: "【云游老道链 · 起点】上游：年龄≥10 ｜ 本节点：置「遇见云游老道」 ｜ 下游：老道传法",
        conditions: [{ type: "age.at_least", value: 10 }],
        maxOccurrences: 1,
        weight: 50,
        effects: [{ type: "flag.set", key: "遇见云游老道" }],
      },
      {
        id: "古迹奇遇",
        description: "雨后山崖塌陷露出一角青铜遗迹，残破禁制之间隐隐透出上古灵光。",
        chainSchedule: "【星图古墟链 · 联动】上游：年龄≥10 ｜ 本节点：可选读「通晓古文」破禁 ｜ 下游：无",
        conditions: [{ type: "age.at_least", value: 10 }],
        weight: 30,
        outcomes: [
          {
            id: "古文破禁",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "cultivation.add", amount: 65 },
              { type: "resource.change", resource: "声望", amount: 25 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
            ],
          },
          {
            id: "获得传承",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "luck",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [
              { type: "cultivation.add", amount: 45 },
              { type: "resource.change", resource: "声望", amount: 20 },
            ],
          },
          {
            id: "巧得丹瓶",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 22 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
            ],
          },
          {
            id: "只得残篇",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 15 },
              { type: "resource.change", resource: "声望", amount: 5 },
            ],
          },
        ],
      },
      {
        id: "萍水相逢",
        description: "山道避雨时与一位佩剑旅人共饮一壶温酒，言谈投机与否全看一时缘法。",
        chainSchedule: "【同道知己链 · 起点】上游：无 ｜ 本节点：可选读「仙盟登记」，得指点置「结识同道」 ｜ 下游：故人书信",
        conditions: [],
        weight: 20,
        outcomes: [
          {
            id: "贵人结缘",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "resource.change", resource: "灵石", amount: 15 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "得到指点",
            conditions: [
              {
                type: "attribute.at_least",
                attribute: "charisma",
                value: 10,
                disturbanceRate: 0.15,
              },
            ],
            effects: [
              { type: "cultivation.add", amount: 8 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "同门相认",
            conditions: [{ type: "flag.exists", key: "仙盟登记" }],
            effects: [
              { type: "cultivation.add", amount: 10 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "结识同道" },
            ],
          },
          {
            id: "擦肩而过",
            conditions: [],
            effects: [{ type: "cultivation.add", amount: 2 }],
          },
        ],
      },
      {
        id: "荒冢残碑",
        description: "荒原尽头矗立半截风化石碑，隐约可辨剑痕交错与指引古冢的古篆方位。",
        chainSchedule: "【剑冢链 · 起点】上游：年龄≥10 ｜ 本节点：可选读「通晓古文」「古冢秘钥」，置「荒冢残碑线索」 ｜ 下游：剑冢得承",
        conditions: [{ type: "age.at_least", value: 10 }],
        maxOccurrences: 1,
        weight: 25,
        outcomes: [
          {
            id: "识破碑文",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "cultivation.add", amount: 26 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "荒冢残碑线索" },
            ],
          },
          {
            id: "凭钥开冢",
            conditions: [{ type: "flag.exists", key: "古冢秘钥" }],
            effects: [
              { type: "cultivation.add", amount: 22 },
              { type: "resource.change", resource: "灵石", amount: 18 },
              { type: "flag.set", key: "荒冢残碑线索" },
            ],
          },
          {
            id: "静心摹拓",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 18 },
              { type: "flag.set", key: "荒冢残碑线索" },
            ],
          },
          {
            id: "草草记下",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 14 },
              { type: "flag.set", key: "荒冢残碑线索" },
            ],
          },
        ],
      },
      {
        id: "剑冢得承",
        description: "依残碑所指步入荒谷剑冢，千百柄锈剑齐鸣震颤，等待有缘人上前拔剑。",
        chainSchedule: "【剑冢链 · 中段】上游：荒冢残碑 ｜ 本节点：读「荒冢残碑线索」、可选读「古冢秘钥」，置「剑冢悟剑」 ｜ 下游：剑意共鸣",
        conditions: [
          { type: "flag.exists", key: "荒冢残碑线索" },
          { type: "technique.active" },
        ],
        maxOccurrences: 1,
        weight: 55,
        outcomes: [
          {
            id: "万剑臣服",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 14, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 50 },
              { type: "resource.change", resource: "声望", amount: 15 },
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "flag.set", key: "剑冢悟剑" },
            ],
          },
          {
            id: "秘钥开剑室",
            conditions: [{ type: "flag.exists", key: "古冢秘钥" }],
            effects: [
              { type: "cultivation.add", amount: 42 },
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "resource.change", resource: "灵石", amount: 25 },
              { type: "flag.set", key: "剑冢悟剑" },
            ],
          },
          {
            id: "拔剑认主",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 30 },
              { type: "inventory.add_item", itemId: "青钢灵剑", amount: 1 },
              { type: "flag.set", key: "剑冢悟剑" },
            ],
          },
          {
            id: "仅得残剑",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 18 },
              { type: "flag.set", key: "剑冢悟剑" },
            ],
          },
        ],
      },
      {
        id: "剑魔反噬",
        description: "识海中残留的剑冢凶煞陡然化作黑衣剑魔，狰狞挥剑欲夺你神识主导权。",
        chainSchedule: "【剑冢与心魔链 · 危机】上游：剑意共鸣 ｜ 本节点：读并清「剑魔反噬伏笔」、可选读「清心道印」，置「清心道印」或「心魔深种」 ｜ 下游：心魔噬体 / 终局镇魔",
        conditions: [{ type: "flag.exists", key: "剑魔反噬伏笔" }],
        cooldown: 16,
        weight: 18,
        outcomes: [
          {
            id: "道印镇剑魔",
            conditions: [{ type: "flag.exists", key: "清心道印" }],
            effects: [
              { type: "cultivation.add", amount: 65 },
              { type: "resource.change", resource: "声望", amount: 15 },
              { type: "flag.unset", key: "剑魔反噬伏笔" },
            ],
          },
          {
            id: "降服剑魔",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 7, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 45 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "flag.unset", key: "剑魔反噬伏笔" },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "以伤换命",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "气血", amount: -22, shieldable: true },
              { type: "cultivation.add", amount: 20 },
              { type: "flag.unset", key: "剑魔反噬伏笔" },
            ],
          },
          {
            id: "反噬入脑",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -30, shieldable: true },
              { type: "flag.unset", key: "剑魔反噬伏笔" },
              { type: "flag.set", key: "心魔深种" },
            ],
          },
        ],
      },
      {
        id: "坊市黑市",
        description: "凭令牌推开隐秘木门，灯火昏暗的黑市里蒙面客纷纷低声兜售秘阵与灵佩。",
        chainSchedule: "【黑市与避雷链 · 出口】上游：坊市拾遗 ｜ 本节点：读并清「黑市令牌」、可选读「震慑黑市」，置「避雷法阵」 ｜ 下游：天雷劫陨 / 雷池淬体 / 强行冲关",
        conditions: [
          { type: "flag.exists", key: "黑市令牌" },
          { type: "resource.at_least", resource: "灵石", value: 25 },
        ],
        cooldown: 8,
        weight: 45,
        outcomes: [
          {
            id: "震慑压价",
            conditions: [{ type: "flag.exists", key: "震慑黑市" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -12 },
              { type: "inventory.add_item", itemId: "聚气玉佩", amount: 1 },
              { type: "flag.set", key: "避雷法阵" },
              { type: "flag.unset", key: "黑市令牌" },
            ],
          },
          {
            id: "豪掷购宝",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: 60 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -45 },
              { type: "inventory.add_item", itemId: "聚气玉佩", amount: 1 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 1 },
              { type: "flag.set", key: "避雷法阵" },
              { type: "flag.unset", key: "黑市令牌" },
            ],
          },
          {
            id: "寻常交易",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -25 },
              { type: "inventory.add_item", itemId: "聚气玉佩", amount: 1 },
              { type: "flag.set", key: "避雷法阵" },
              { type: "flag.unset", key: "黑市令牌" },
            ],
          },
          {
            id: "遭坑高价",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -25 },
              { type: "flag.set", key: "避雷法阵" },
              { type: "flag.unset", key: "黑市令牌" },
            ],
          },
        ],
      },
      {
        id: "寒潭采莲",
        description: "幽谷寒潭冰雾缭绕，潭心静静浮着一株晶莹雪莲，刺骨寒气令人呼吸一滞。",
        chainSchedule: "【寒毒与医修链 · 起点】上游：炼气及以上 ｜ 本节点：可选水灵根/药理护体，失败置「寒毒入髓」 ｜ 下游：寒毒发作 / 灵泉驱毒 / 血枯神散 / 医修施针",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        cooldown: 12,
        weight: 22,
        outcomes: [
          {
            id: "水灵护体",
            conditions: [{ type: "innate.main_root_is", element: "水" }],
            effects: [
              { type: "cultivation.add", amount: 38 },
              { type: "inventory.add_item", itemId: "千年雪莲", amount: 1 },
            ],
          },
          {
            id: "安然采得",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 28 },
              { type: "inventory.add_item", itemId: "千年雪莲", amount: 1 },
            ],
          },
          {
            id: "药理护心",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "cultivation.add", amount: 20 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -10, shieldable: true },
            ],
          },
          {
            id: "寒毒侵体",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 18 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -25, shieldable: true },
              { type: "flag.set", key: "寒毒入髓" },
            ],
          },
        ],
      },
      {
        id: "医修施针",
        description: "山间偶遇一位背负银针匣的散修杏林客，见你懂些药理便热心邀你坐下调息。",
        chainSchedule: "【寒毒与医修链 · 关键救济】上游：丹铺学徒 ｜ 本节点：读「习得药理」、可清「寒毒入髓」「败战道伤」，置「医修续命」 ｜ 下游：重伤败亡 / 血枯神散",
        conditions: [{ type: "flag.exists", key: "习得药理" }],
        cooldown: 8,
        weight: 48,
        outcomes: [
          {
            id: "金针拔毒",
            conditions: [{ type: "flag.exists", key: "寒毒入髓" }],
            effects: [
              { type: "resource.restore_percent", resource: "气血", ratio: 0.6 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.unset", key: "寒毒入髓" },
              { type: "flag.set", key: "医修续命" },
            ],
          },
          {
            id: "道伤初愈",
            conditions: [{ type: "flag.exists", key: "败战道伤" }],
            effects: [
              { type: "resource.restore_percent", resource: "气血", ratio: 0.55 },
              { type: "flag.unset", key: "败战道伤" },
              { type: "flag.set", key: "医修续命" },
            ],
          },
          {
            id: "交流丹道",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.restore_percent", resource: "气血", ratio: 0.5 },
              { type: "inventory.add_item", itemId: "回春散", amount: 1 },
              { type: "flag.set", key: "医修续命" },
            ],
          },
          {
            id: "寻常调理",
            conditions: [],
            effects: [
              { type: "resource.restore_percent", resource: "气血", ratio: 0.5 },
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "flag.set", key: "医修续命" },
            ],
          },
        ],
      },
      {
        id: "外门大比",
        description: "锣鼓震天，演武广场人山人海，各方翘楚齐聚擂台争夺晋升内门的席位。",
        chainSchedule: "【仙盟进阶链 · 高潮】上游：仙师考校 ｜ 本节点：读「获准大比」、可选读「剑心通明」，置「晋升内门」 ｜ 下游：内门赐宝",
        conditions: [{ type: "flag.exists", key: "获准大比" }],
        maxOccurrences: 1,
        weight: 60,
        outcomes: [
          {
            id: "剑压群雄",
            conditions: [{ type: "flag.exists", key: "剑心通明" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 28 },
              { type: "resource.change", resource: "灵石", amount: 55 },
              { type: "inventory.add_item", itemId: "灵蚕法衣", amount: 1 },
              { type: "flag.set", key: "晋升内门" },
            ],
          },
          {
            id: "大比夺魁",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 20 },
              { type: "resource.change", resource: "灵石", amount: 40 },
              { type: "inventory.add_item", itemId: "灵蚕法衣", amount: 1 },
              { type: "flag.set", key: "晋升内门" },
            ],
          },
          {
            id: "苦战晋级",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "cultivation.add", amount: 22 },
              { type: "resource.change", resource: "气血", amount: -10, shieldable: true },
              { type: "flag.set", key: "晋升内门" },
            ],
          },
          {
            id: "惜败晋级",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 6 },
              { type: "cultivation.add", amount: 15 },
              { type: "flag.set", key: "晋升内门" },
            ],
          },
        ],
      },
      {
        id: "内门赐宝",
        description: "踏入内门主殿，传功长老端坐云床俯视新晋弟子，命侍童奉上秘藏宝匣。",
        chainSchedule: "【仙盟进阶链 · 终点】上游：外门大比 ｜ 本节点：读「晋升内门」且需有主修功法，授「春风化雨功」 ｜ 下游：无",
        conditions: [
          { type: "flag.exists", key: "晋升内门" },
          { type: "technique.active" },
        ],
        maxOccurrences: 1,
        weight: 70,
        outcomes: [
          {
            id: "长老厚赏",
            conditions: [{ type: "resource.at_least", resource: "声望", value: 60 }],
            effects: [
              { type: "cultivation.add", amount: 65 },
              { type: "inventory.add_item", itemId: "凝神灵戒", amount: 1 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "technique.learn", techniqueId: "春风化雨功" },
            ],
          },
          {
            id: "药堂加赐",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "cultivation.add", amount: 45 },
              { type: "inventory.add_item", itemId: "凝神灵戒", amount: 1 },
              { type: "inventory.add_item", itemId: "聚灵丹", amount: 2 },
              { type: "technique.learn", techniqueId: "春风化雨功" },
            ],
          },
          {
            id: "中规中矩",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 48 },
              { type: "inventory.add_item", itemId: "凝神灵戒", amount: 1 },
              { type: "technique.learn", techniqueId: "春风化雨功" },
            ],
          },
          {
            id: "从简领宝",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 40 },
              { type: "inventory.add_item", itemId: "凝神灵戒", amount: 1 },
              { type: "technique.learn", techniqueId: "春风化雨功" },
            ],
          },
        ],
      },
      {
        id: "古墟星图",
        description: "将线索残卷按古文次序铺展，夜空星光竟投影于纸面，勾勒出隐秘碑林方位。",
        chainSchedule: "【星图古墟链 · 中段】上游：古墟夺宝客 + 抄录古籍 ｜ 本节点：读「古墟星图线索」「通晓古文」、可选读「古墓遗宝」，置「星图解译」 ｜ 下游：紫府悟道碑",
        conditions: [
          { type: "flag.exists", key: "古墟星图线索" },
          { type: "flag.exists", key: "通晓古文" },
        ],
        maxOccurrences: 1,
        weight: 60,
        outcomes: [
          {
            id: "古墓印证",
            conditions: [{ type: "flag.exists", key: "古墓遗宝" }],
            effects: [
              { type: "cultivation.add", amount: 95 },
              { type: "resource.change", resource: "灵石", amount: 80 },
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "flag.set", key: "星图解译" },
            ],
          },
          {
            id: "推演星轨",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 80 },
              { type: "resource.change", resource: "灵石", amount: 65 },
              { type: "flag.set", key: "星图解译" },
            ],
          },
          {
            id: "星光照脉",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 70 },
              { type: "resource.change", resource: "真气", amount: 40 },
              { type: "flag.set", key: "星图解译" },
            ],
          },
          {
            id: "初译星图",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 60 },
              { type: "resource.change", resource: "灵石", amount: 50 },
              { type: "flag.set", key: "星图解译" },
            ],
          },
        ],
      },
      {
        id: "雷池淬体",
        description: "绝壁雷谷电蛇狂舞，传闻踏入浅池借天威洗炼筋骨可脱胎换骨，却也九死一生。",
        chainSchedule: "【避雷与道伤链 · 风险奇遇】上游：筑基及以上 ｜ 本节点：可选读「避雷法阵」，成置「避雷法阵」败置「败战道伤」 ｜ 下游：重伤败亡",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        cooldown: 12,
        weight: 18,
        outcomes: [
          {
            id: "雷阵引灵",
            conditions: [{ type: "flag.exists", key: "避雷法阵" }],
            effects: [
              { type: "cultivation.add", amount: 110 },
              { type: "inventory.add_item", itemId: "玄铁护身甲", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 12 },
            ],
          },
          {
            id: "淬体有成",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 70 },
              { type: "inventory.add_item", itemId: "玄铁护身甲", amount: 1 },
              { type: "flag.set", key: "避雷法阵" },
            ],
          },
          {
            id: "勉强退避",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "气血", amount: -20, shieldable: true },
              { type: "cultivation.add", amount: 25 },
            ],
          },
          {
            id: "雷劫失控",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -50, shieldable: true },
              { type: "flag.set", key: "败战道伤" },
            ],
          },
        ],
      },
      {
        id: "魔修诱道",
        description: "幽暗松影间现出一道黑袍身影，低语许诺速成神通，只看你道心是否动摇。",
        chainSchedule: "【心魔与魔渊链 · 抉择】上游：筑基及以上 ｜ 本节点：可选读「剑心通明」，坚守置「清心道印」堕魔置「心魔深种」 ｜ 下游：心魔噬体 / 终局镇魔",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        cooldown: 16,
        weight: 12,
        outcomes: [
          {
            id: "剑斩妖言",
            conditions: [{ type: "flag.exists", key: "剑心通明" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 18 },
              { type: "cultivation.add", amount: 40 },
              { type: "technique.learn_art", artId: "金刚伏魔印" },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "坚守本心",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 8, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "technique.learn_art", artId: "金刚伏魔印" },
              { type: "flag.set", key: "清心道印" },
            ],
          },
          {
            id: "虚与委蛇",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 25 },
              { type: "cultivation.add", amount: 20 },
            ],
          },
          {
            id: "贪功堕魔",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 65 },
              { type: "resource.change", resource: "声望", amount: -15 },
              { type: "flag.set", key: "心魔深种" },
            ],
          },
        ],
      },
      {
        id: "蛇窟灵草",
        description: "顺着林间妖蛇留下的腥迹拨开藤蔓，潮湿石窟深处竟泛着数株百年灵芝微光。",
        chainSchedule: "【蛇窟链 · 出口】上游：林间妖蛇 ｜ 本节点：读并清「寻得蛇窟踪迹」、可选读「习得药理」 ｜ 下游：无",
        conditions: [{ type: "flag.exists", key: "寻得蛇窟踪迹" }],
        maxOccurrences: 1,
        weight: 55,
        outcomes: [
          {
            id: "药理全采",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "cultivation.add", amount: 34 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 3 },
              { type: "flag.unset", key: "寻得蛇窟踪迹" },
            ],
          },
          {
            id: "满载而归",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 28 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 2 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
              { type: "flag.unset", key: "寻得蛇窟踪迹" },
            ],
          },
          {
            id: "巧避蛇群",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 24 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 2 },
              { type: "flag.unset", key: "寻得蛇窟踪迹" },
            ],
          },
          {
            id: "仓促采摘",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 16 },
              { type: "inventory.add_item", itemId: "百年灵芝", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -8, shieldable: true },
              { type: "flag.unset", key: "寻得蛇窟踪迹" },
            ],
          },
        ],
      },
      {
        id: "破译邪修密信",
        description: "你燃起微弱灵火炙烤缴获的油封密信，隐匿的暗红符字一行行浮现纸面。",
        chainSchedule: "【血煞追杀链 · 中段】上游：邪修劫道 ｜ 本节点：读并清「截获邪修密信」、可选读「通晓古文」「仙盟登记」，置「血煞宿敌」 ｜ 下游：茶肆论道",
        conditions: [{ type: "flag.exists", key: "截获邪修密信" }],
        maxOccurrences: 1,
        weight: 55,
        outcomes: [
          {
            id: "古文彻译",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 20 },
              { type: "resource.change", resource: "灵石", amount: 65 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "flag.unset", key: "截获邪修密信" },
              { type: "flag.set", key: "血煞宿敌" },
            ],
          },
          {
            id: "上报仙盟",
            conditions: [{ type: "flag.exists", key: "仙盟登记" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 24 },
              { type: "resource.change", resource: "灵石", amount: 55 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "flag.unset", key: "截获邪修密信" },
              { type: "flag.set", key: "血煞宿敌" },
            ],
          },
          {
            id: "顺藤摸瓜",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 16 },
              { type: "resource.change", resource: "灵石", amount: 50 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "flag.unset", key: "截获邪修密信" },
              { type: "flag.set", key: "血煞宿敌" },
            ],
          },
          {
            id: "略窥一二",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "resource.change", resource: "灵石", amount: 45 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "flag.unset", key: "截获邪修密信" },
              { type: "flag.set", key: "血煞宿敌" },
            ],
          },
        ],
      },
      {
        id: "知己赠宝",
        description: "昔日并肩突围的挚友远道登门，解下背上赤光流动的古匣郑重交托于你。",
        chainSchedule: "【同道知己链 · 终点】上游：护友突围 ｜ 本节点：读「生死之交」且需有主修功法，授「烈阳焚天诀」 ｜ 下游：无",
        conditions: [
          { type: "flag.exists", key: "生死之交" },
          { type: "technique.active" },
        ],
        maxOccurrences: 1,
        weight: 65,
        outcomes: [
          {
            id: "故人重逢",
            conditions: [{ type: "flag.exists", key: "故人相约" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 18 },
              { type: "cultivation.add", amount: 60 },
              { type: "inventory.add_item", itemId: "赤阳真火剑", amount: 1 },
              { type: "technique.learn", techniqueId: "烈阳焚天诀" },
            ],
          },
          {
            id: "火灵相契",
            conditions: [{ type: "innate.main_root_is", element: "火" }],
            effects: [
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "cultivation.add", amount: 70 },
              { type: "inventory.add_item", itemId: "赤阳真火剑", amount: 1 },
              { type: "technique.learn", techniqueId: "烈阳焚天诀" },
            ],
          },
          {
            id: "倾囊相授",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "inventory.add_item", itemId: "赤阳真火剑", amount: 1 },
              { type: "inventory.add_item", itemId: "归元灵丹", amount: 1 },
              { type: "technique.learn", techniqueId: "烈阳焚天诀" },
            ],
          },
          {
            id: "珍重收宝",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "inventory.add_item", itemId: "赤阳真火剑", amount: 1 },
              { type: "technique.learn", techniqueId: "烈阳焚天诀" },
            ],
          },
        ],
      },
      {
        id: "虚空裂隙",
        description: "怀中天魔印记隐隐发烫，身侧虚空竟无声裂开一道狭缝，太古雷光与魔雾交织。",
        chainSchedule: "【魔渊天魔链 · 终点】上游：域外天魔探子 ｜ 本节点：读并清「天魔印记」、可选读「斩灭魔影」「领悟太虚真意」，授「紫霄神雷诀」或置「败战道伤」 ｜ 下游：重伤败亡",
        conditions: [
          { type: "flag.exists", key: "天魔印记" },
          { type: "technique.active" },
        ],
        cooldown: 14,
        weight: 45,
        outcomes: [
          {
            id: "斩魔镇隙",
            conditions: [{ type: "flag.exists", key: "斩灭魔影" }],
            effects: [
              { type: "cultivation.add", amount: 260 },
              { type: "inventory.add_item", itemId: "太虚古剑", amount: 1 },
              { type: "technique.learn", techniqueId: "紫霄神雷诀" },
              { type: "flag.unset", key: "天魔印记" },
            ],
          },
          {
            id: "逆夺秘宝",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 180 },
              { type: "inventory.add_item", itemId: "太虚古剑", amount: 1 },
              { type: "technique.learn", techniqueId: "紫霄神雷诀" },
              { type: "flag.unset", key: "天魔印记" },
            ],
          },
          {
            id: "星图定空",
            conditions: [{ type: "flag.exists", key: "领悟太虚真意" }],
            effects: [
              { type: "cultivation.add", amount: 120 },
              { type: "resource.change", resource: "灵石", amount: 90 },
              { type: "flag.unset", key: "天魔印记" },
            ],
          },
          {
            id: "裂隙反噬",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "气血", amount: -90, shieldable: true },
              { type: "flag.set", key: "败战道伤" },
            ],
          },
        ],
      },
      {
        id: "灵石矿脉",
        description: "山洪冲刷出一条幽深岩缝，火把照耀下层层叠叠的灵石晶簇熠熠生辉。",
        chainSchedule: "【仙盟进阶链 · 联动】上游：无 ｜ 本节点：可选读「仙盟登记」或土灵根寻脉 ｜ 下游：无",
        conditions: [],
        cooldown: 12,
        weight: 20,
        outcomes: [
          {
            id: "独吞富矿",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 80 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 2 },
            ],
          },
          {
            id: "仙盟共采",
            conditions: [{ type: "flag.exists", key: "仙盟登记" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 50 },
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "inventory.add_item", itemId: "下品妖核", amount: 1 },
            ],
          },
          {
            id: "土灵寻脉",
            conditions: [{ type: "innate.main_root_is", element: "土" }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: 65 },
              { type: "cultivation.add", amount: 15 },
            ],
          },
          {
            id: "仅得碎晶",
            conditions: [],
            effects: [{ type: "resource.change", resource: "灵石", amount: 20 }],
          },
        ],
      },
      {
        id: "前辈坐化洞府",
        description: "悬崖云海后藏着一处结界将熄的洞府，蒲团上一具玉骨端坐不朽，身旁遗留宝衣与玉简。",
        chainSchedule: "【高阶悟道链 · 联动】上游：筑基及以上且有主修功法 ｜ 本节点：可选读「通晓古文」「清心道印」，授「九转金身功」 ｜ 下游：无",
        conditions: [
          { type: "realm.at_least", stage: "筑基", phase: "初期" },
          { type: "technique.active" },
        ],
        maxOccurrences: 1,
        weight: 18,
        outcomes: [
          {
            id: "古文启阵",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "cultivation.add", amount: 180 },
              { type: "resource.change", resource: "灵石", amount: 90 },
              { type: "inventory.add_item", itemId: "紫云宝衣", amount: 1 },
              { type: "technique.learn", techniqueId: "九转金身功" },
            ],
          },
          {
            id: "道印受钵",
            conditions: [{ type: "flag.exists", key: "清心道印" }],
            effects: [
              { type: "cultivation.add", amount: 160 },
              { type: "resource.change", resource: "声望", amount: 20 },
              { type: "inventory.add_item", itemId: "紫云宝衣", amount: 1 },
              { type: "technique.learn", techniqueId: "九转金身功" },
            ],
          },
          {
            id: "福缘深厚",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 150 },
              { type: "resource.change", resource: "灵石", amount: 80 },
              { type: "inventory.add_item", itemId: "紫云宝衣", amount: 1 },
              { type: "technique.learn", techniqueId: "九转金身功" },
            ],
          },
          {
            id: "敬拜受礼",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "cultivation.add", amount: 130 },
              { type: "resource.change", resource: "灵石", amount: 65 },
              { type: "inventory.add_item", itemId: "紫云宝衣", amount: 1 },
              { type: "technique.learn", techniqueId: "九转金身功" },
            ],
          },
          {
            id: "仅得遗物",
            conditions: [],
            effects: [
              { type: "cultivation.add", amount: 120 },
              { type: "resource.change", resource: "灵石", amount: 60 },
              { type: "inventory.add_item", itemId: "紫云宝衣", amount: 1 },
              { type: "technique.learn", techniqueId: "九转金身功" },
            ],
          },
        ],
      },
      {
        id: "游方铸器师",
        description: "山亭避雨之际遇上一位背负巨锤的灰袍炼器大宗师，见你谈吐间颇识器纹，遂顺手赠出几样奇珍。",
        chainSchedule: "【炼器匠师链 · 奇遇】上游：年龄≥10 ｜ 本节点：可选读「匠师结缘」，赠送点灵石/天工玉/锁词符 ｜ 下游：无",
        conditions: [{ type: "age.at_least", value: 10 }],
        cooldown: 10,
        weight: 22,
        outcomes: [
          {
            id: "宗师赏识",
            conditions: [{ type: "flag.exists", key: "匠师结缘" }],
            effects: [
              { type: "forging.add_currency", currencyId: "天工玉", amount: 1 },
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
              { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
            ],
          },
          {
            id: "慧眼论器",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "forging.add_currency", currencyId: "点灵石", amount: 2 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
          {
            id: "赠予淬材",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 2 },
            ],
          },
          {
            id: "留下矿砂",
            conditions: [],
            effects: [
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "青鸾啼竹林",
        description: "幽深青竹林忽响清越啼鸣，一只羽翼泛着碧光的青鸾灵雀歪头打量你袖间的灵气气息。",
        chainSchedule: "【灵兽结缘链 · 青鸾】上游：年龄≥10 ｜ 本节点：读「通晓御兽」或木灵根/魅力/运气，解锁灵兽「青鸾灵雀」并置「结缘灵禽」 ｜ 下游：无",
        conditions: [{ type: "age.at_least", value: 10 }],
        maxOccurrences: 1,
        weight: 20,
        outcomes: [
          {
            id: "御兽缔约",
            conditions: [{ type: "flag.exists", key: "通晓御兽" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" },
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 2 },
              { type: "resource.change", resource: "声望", amount: 10 },
              { type: "flag.set", key: "结缘灵禽" },
            ],
          },
          {
            id: "木灵相引",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" },
              { type: "inventory.add_item", itemId: "回春露", amount: 1 },
              { type: "flag.set", key: "结缘灵禽" },
            ],
          },
          {
            id: "诚心感召",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "青鸾灵雀" },
              { type: "cultivation.add", amount: 18 },
              { type: "flag.set", key: "结缘灵禽" },
            ],
          },
          {
            id: "惊飞留羽",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 1 },
              { type: "cultivation.add", amount: 8 },
            ],
          },
        ],
      },
      {
        id: "玄岩古潭龟",
        description: "古潭水面冒起连串气泡，一头背刻厚土八卦纹路的玄岩灵龟慢悠悠爬上青石朝你轻点首级。",
        chainSchedule: "【灵兽结缘链 · 玄岩】上游：炼气及以上 ｜ 本节点：读「通晓御兽」或土灵根/体魄，解锁灵兽「玄岩灵龟」并置「结缘灵龟」 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "炼气", phase: "初期" }],
        maxOccurrences: 1,
        weight: 18,
        outcomes: [
          {
            id: "灵契认主",
            conditions: [{ type: "flag.exists", key: "通晓御兽" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "玄岩灵龟" },
              { type: "inventory.add_item", itemId: "万年息壤", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 12 },
              { type: "flag.set", key: "结缘灵龟" },
            ],
          },
          {
            id: "厚土共鸣",
            conditions: [{ type: "innate.main_root_is", element: "土" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "玄岩灵龟" },
              { type: "cultivation.add", amount: 30 },
              { type: "flag.set", key: "结缘灵龟" },
            ],
          },
          {
            id: "沉稳结缘",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "玄岩灵龟" },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 1 },
              { type: "flag.set", key: "结缘灵龟" },
            ],
          },
          {
            id: "潜渊留砂",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 2 },
              { type: "cultivation.add", amount: 10 },
            ],
          },
        ],
      },
      {
        id: "赤焰栖火鸦",
        description: "熔岩峡谷崖畔燃起赤红孤火，一只三足赤焰火鸦振翼嘶鸣，灼灼灵瞳直视来者。",
        chainSchedule: "【灵兽结缘链 · 火鸦】上游：筑基及以上 ｜ 本节点：读「通晓御兽」或火灵根/意志，解锁灵兽「赤焰火鸦」并置「结缘火鸦」 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        maxOccurrences: 1,
        weight: 18,
        outcomes: [
          {
            id: "驯服火灵",
            conditions: [{ type: "flag.exists", key: "通晓御兽" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "赤焰火鸦" },
              { type: "inventory.add_item", itemId: "地火炎晶", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 14 },
              { type: "flag.set", key: "结缘火鸦" },
            ],
          },
          {
            id: "离火归心",
            conditions: [{ type: "innate.main_root_is", element: "火" }],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "赤焰火鸦" },
              { type: "cultivation.add", amount: 45 },
              { type: "flag.set", key: "结缘火鸦" },
            ],
          },
          {
            id: "坚毅降服",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sanctuary.unlock_beast", beastId: "赤焰火鸦" },
              { type: "forging.add_currency", currencyId: "点灵石", amount: 1 },
              { type: "flag.set", key: "结缘火鸦" },
            ],
          },
          {
            id: "火羽掠空",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "地火炎晶", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -10, shieldable: true },
            ],
          },
        ],
      },
      {
        id: "万宝大拍会",
        description: "城中万宝阁灯火通明，高台玉盘依次揭晓天工玉、灵粹与稀世丹药，台下竞价声此起彼伏。",
        chainSchedule: "【商贾拍卖链 · 奇遇】上游：灵石≥80 ｜ 本节点：消耗灵石拍下稀有炼器通货或高阶丹药 ｜ 下游：无",
        conditions: [{ type: "resource.at_least", resource: "灵石", value: 80 }],
        cooldown: 10,
        weight: 20,
        outcomes: [
          {
            id: "豪拍仙粹",
            conditions: [{ type: "resource.at_least", resource: "灵石", value: 160 }],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -120 },
              { type: "forging.add_currency", currencyId: "崇高灵粹", amount: 1 },
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
              { type: "inventory.add_item", itemId: "九转还魂丹", amount: 1 },
            ],
          },
          {
            id: "智竞天工",
            conditions: [
              { type: "attribute.at_least", attribute: "charisma", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -70 },
              { type: "forging.add_currency", currencyId: "天工玉", amount: 1 },
              { type: "inventory.add_item", itemId: "紫霄金丹", amount: 1 },
            ],
          },
          {
            id: "竞得丹瓶",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "resource.change", resource: "灵石", amount: -60 },
              { type: "inventory.add_item", itemId: "铸脉灵丹", amount: 1 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 2 },
            ],
          },
          {
            id: "惜败退场",
            conditions: [],
            effects: [
              { type: "resource.change", resource: "声望", amount: 4 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "宗门密令行",
        description: "夜深时宗门信使悄然送达一枚封蜡密令，托你暗中护送秘材穿越边境关隘。",
        chainSchedule: "【宗门历练链 · 奇遇】上游：已加入宗门 ｜ 本节点：读 sect.joined，授予高额宗门贡献与天工玉/丹药 ｜ 下游：无",
        conditions: [{ type: "sect.joined" }],
        cooldown: 10,
        weight: 26,
        outcomes: [
          {
            id: "圆满复命",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 75 },
              { type: "forging.add_currency", currencyId: "天工玉", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 12 },
            ],
          },
          {
            id: "机智避险",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 55 },
              { type: "inventory.add_item", itemId: "龙虎锻体丹", amount: 1 },
            ],
          },
          {
            id: "稳妥交割",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "sect.add_contribution", amount: 40 },
              { type: "resource.change", resource: "灵石", amount: 30 },
            ],
          },
          {
            id: "遇阻负伤",
            conditions: [],
            effects: [
              { type: "sect.add_contribution", amount: 20 },
              { type: "resource.change", resource: "气血", amount: -18, shieldable: true },
            ],
          },
        ],
      },
      {
        id: "上古器冢遗",
        description: "乱石岭下塌陷出半座古老锻炉殿堂，炉膛虽冷，案台上仍静置着数块未腐的灵材与神玉。",
        chainSchedule: "【炼器匠师链 · 奇遇终点】上游：筑基及以上 ｜ 本节点：可选读「匠师结缘」「通晓古文」，收获高阶材料与天工玉 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        maxOccurrences: 1,
        weight: 18,
        outcomes: [
          {
            id: "古炉启藏",
            conditions: [{ type: "flag.exists", key: "匠师结缘" }],
            effects: [
              { type: "inventory.add_item", itemId: "庚金剑魄", amount: 1 },
              { type: "forging.add_currency", currencyId: "天工玉", amount: 2 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 3 },
            ],
          },
          {
            id: "破译炉铭",
            conditions: [{ type: "flag.exists", key: "通晓古文" }],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 2 },
              { type: "forging.add_currency", currencyId: "天工玉", amount: 1 },
              { type: "cultivation.add", amount: 65 },
            ],
          },
          {
            id: "拾得寒铁",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 1 },
              { type: "forging.add_currency", currencyId: "淬灵晶", amount: 2 },
            ],
          },
          {
            id: "仅收余料",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "赤铜砂", amount: 2 },
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 1 },
            ],
          },
        ],
      },
      {
        id: "古塔残碑现",
        description: "踏破试炼塔多道关卡后，一层隐秘暗格在灵气震荡中缓缓开启，露出刻满星文的残破玉碑。",
        chainSchedule: "【试炼塔参悟链 · 奇遇】上游：试炼塔最高通关≥6层 ｜ 本节点：读 pagoda.at_least，奖励崇高灵粹/锁词符/九天星砂 ｜ 下游：无",
        conditions: [{ type: "pagoda.at_least", floor: 6 }],
        cooldown: 12,
        weight: 22,
        outcomes: [
          {
            id: "星碑启秘",
            conditions: [{ type: "pagoda.at_least", floor: 15 }],
            effects: [
              { type: "inventory.add_item", itemId: "九天星砂", amount: 1 },
              { type: "forging.add_currency", currencyId: "崇高灵粹", amount: 1 },
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
            ],
          },
          {
            id: "残碑赐符",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "forging.add_currency", currencyId: "锁词符", amount: 1 },
              { type: "cultivation.add", amount: 75 },
              { type: "resource.change", resource: "声望", amount: 10 },
            ],
          },
          {
            id: "拓下纹路",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "forging.add_currency", currencyId: "天工玉", amount: 1 },
              { type: "cultivation.add", amount: 48 },
            ],
          },
          {
            id: "碑影消散",
            conditions: [],
            effects: [
              { type: "forging.add_currency", currencyId: "洗练砂", amount: 2 },
              { type: "cultivation.add", amount: 24 },
            ],
          },
        ],
      },
      {
        id: "幽冥寒泉矿",
        description: "荒原裂隙深处涌出刺骨黑水，石壁缝隙里泛着幽蓝金属冷芒，正是罕见的幽冥寒铁矿脉。",
        chainSchedule: "【寒毒与奇矿链 · 奇遇】上游：筑基及以上 ｜ 本节点：水灵根与体魄免寒毒，失利置「寒毒入髓」 ｜ 下游：寒毒发作 / 灵泉驱毒",
        conditions: [{ type: "realm.at_least", stage: "筑基", phase: "初期" }],
        cooldown: 12,
        weight: 18,
        outcomes: [
          {
            id: "水灵采矿",
            conditions: [{ type: "innate.main_root_is", element: "水" }],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 2 },
              { type: "inventory.add_item", itemId: "冰心辟魔丹", amount: 1 },
            ],
          },
          {
            id: "强体抵寒",
            conditions: [
              { type: "attribute.at_least", attribute: "constitution", value: 12, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 2 },
              { type: "cultivation.add", amount: 35 },
            ],
          },
          {
            id: "慎取边缘",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 10, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -10, shieldable: true },
            ],
          },
          {
            id: "寒气入体",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "幽冥寒铁", amount: 1 },
              { type: "resource.change", resource: "气血", amount: -22, shieldable: true },
              { type: "flag.set", key: "寒毒入髓" },
            ],
          },
        ],
      },
      {
        id: "建木残枝荫",
        description: "古森迷雾散尽后显现一株半枯半荣的太古残木，枝干流淌着磅礴造化生机，令人神魂为之一震。",
        chainSchedule: "【造化仙材链 · 奇遇】上游：金丹及以上 ｜ 本节点：可选木灵根/福缘，收获建木神芯与无上丹药 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "金丹", phase: "初期" }],
        maxOccurrences: 1,
        weight: 16,
        outcomes: [
          {
            id: "青帝赐芯",
            conditions: [{ type: "innate.main_root_is", element: "木" }],
            effects: [
              { type: "inventory.add_item", itemId: "建木神芯", amount: 2 },
              { type: "inventory.add_item", itemId: "太初悟道仙丹", amount: 1 },
              { type: "cultivation.add", amount: 180 },
            ],
          },
          {
            id: "造化垂青",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "建木神芯", amount: 1 },
              { type: "inventory.add_item", itemId: "九转还魂丹", amount: 1 },
            ],
          },
          {
            id: "静享灵荫",
            conditions: [
              { type: "attribute.at_least", attribute: "willpower", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "建木神芯", amount: 1 },
              { type: "cultivation.add", amount: 120 },
            ],
          },
          {
            id: "采得灵藤",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "青木灵藤", amount: 3 },
              { type: "cultivation.add", amount: 65 },
            ],
          },
        ],
      },
      {
        id: "天机丹炉现",
        description: "一座覆满青苔的古丹炉于山腹裂谷悄然显形，揭开炉盖竟仍余数枚药力完好的高品宝丹。",
        chainSchedule: "【丹器联动链 · 奇遇终点】上游：金丹及以上 ｜ 本节点：可选读「习得药理」，奖励龙虎锻体丹/紫霄金丹/九转还魂丹 ｜ 下游：无",
        conditions: [{ type: "realm.at_least", stage: "金丹", phase: "初期" }],
        cooldown: 14,
        weight: 18,
        outcomes: [
          {
            id: "药理启丹",
            conditions: [{ type: "flag.exists", key: "习得药理" }],
            effects: [
              { type: "inventory.add_item", itemId: "九转还魂丹", amount: 1 },
              { type: "inventory.add_item", itemId: "龙虎锻体丹", amount: 1 },
              { type: "resource.change", resource: "声望", amount: 14 },
            ],
          },
          {
            id: "巧开秘封",
            conditions: [
              { type: "attribute.at_least", attribute: "intelligence", value: 13, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "紫霄金丹", amount: 1 },
              { type: "inventory.add_item", itemId: "地火炎晶", amount: 2 },
            ],
          },
          {
            id: "收得余丹",
            conditions: [
              { type: "attribute.at_least", attribute: "luck", value: 11, disturbanceRate: 0.15 },
            ],
            effects: [
              { type: "inventory.add_item", itemId: "龙虎锻体丹", amount: 1 },
              { type: "cultivation.add", amount: 90 },
            ],
          },
          {
            id: "丹火余温",
            conditions: [],
            effects: [
              { type: "inventory.add_item", itemId: "地火炎晶", amount: 1 },
              { type: "cultivation.add", amount: 60 },
            ],
          },
        ],
      },
    ],
  },
] satisfies readonly LifeEventPoolDefinition[]
