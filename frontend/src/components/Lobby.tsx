import { useState } from 'react'
import { STANDALONE, useStore } from '../store'
import { InstallButton, OfflineWarn } from './Install'
import { GuideButton } from './Guide'
import { DICTS } from '../i18n'
import { JOKER_KIND } from '../tiles'
import { Tile } from './Tile'
import type { Rules } from '../types'

const DEFAULT_RULES: Rules = {
  ruleset: 'orama108',
  use_jokers: true,
  min_points: 5,
  kim_discard_rule: 'locked',
  point_cap: null,
  allow_multiple_winners: false,
  missed_win_lock: false,
  kong_paid_on_draw: false,
  added_kong_from_discard: false,
  match_mode: 'tournament',
  games_per_match: 8,
  rate: 100,
  gambling_kong_pay: false,
  claim_timeout_s: 10,
  hk_spicy: 'half',
  hk_discard_pays: 'all',
  hk_seven_pairs: false,
  hk_flower_win: false,
  hk_flowers_count: false,
}

/** What each point table starts with when you pick it (the server fixes the rest). ORAMA 108 is a tournament
 * table, so it starts as a tournament; the others start as gambling (coins), which is more fun for a newcomer
 * who just picks a table and plays. Either can still be changed below. */
const TABLE_DEFAULTS: Record<Exclude<Rules['ruleset'], 'beginner'>, Partial<Rules>> = {
  kim_classic: { min_points: 5, point_cap: null, use_jokers: true, match_mode: 'gambling' },
  orama108: { min_points: 5, point_cap: null, use_jokers: true, match_mode: 'tournament' },
  hk: { min_points: 3, point_cap: 10, use_jokers: false, match_mode: 'gambling', hk_seven_pairs: false },
  mcr: { min_points: 8, point_cap: null, use_jokers: false, match_mode: 'gambling' },
}

/** The Beginner table: its own short pattern list (engine/scoring_beginner.ts), with or without the four Joker tiles. */
const BEGINNER: Partial<Rules> = { ruleset: 'beginner', min_points: 0, point_cap: null, use_jokers: false, match_mode: 'gambling', kim_discard_rule: 'locked' }
/** Its hands are small (2 points on average, 4 with Jokers). At 200 somebody is broke after about 40 rounds, or 20 with
 * Jokers, so a game comes to an end; the biggest hands cost about 6,000 of the 10,000 coins. */
const BEGINNER_RATE = 200
export const isBeginner = (r: { ruleset?: string } | null | undefined) => r?.ruleset === 'beginner'
/** Remembered from when the Beginner table was Hong Kong without a minimum. */
const wasBeginner = (r: Rules) => r.ruleset === 'hk' && Number(r.min_points) === 0

/** The biggest single payment of one hand, in points before the rate: HK = the limit's base (faan table),
 *  MCR = 8 + an 88-point hand with a few extras. Used to keep one limit hand inside the 10,000-coin start. */
const hkLimitBase = (cap: number, spicy: string) => (spicy === 'full' ? 2 ** cap : [1, 2, 4, 8, 16, 24, 32, 48, 64, 96, 128, 192, 256, 384][cap])
const MCR_TOP = 8 + 100

/** Suggested rate: the largest round stake where one limit hand costs at most about 6,400 of the 10,000 coins
 *  (as much as ORAMA's biggest simulated loss at its rate 100). Half spicy at limit 10 gives 50. */
const suggestRate = (top: number) => [100, 50, 25, 20, 10, 5, 2, 1].find((r) => top * r <= 6400) ?? 1

/** The stake a table starts with: ORAMA 108 / KIM 100; Hong Kong from its limit and faan table; MCR 50. */
const tableRate = (r: Rules) =>
  r.ruleset === 'hk' ? suggestRate(hkLimitBase(r.point_cap ?? 10, r.hk_spicy ?? 'half'))
    : r.ruleset === 'mcr' ? suggestRate(MCR_TOP)
      : r.ruleset === 'beginner' ? BEGINNER_RATE
      : DEFAULT_RULES.rate

/** New game / settings: opponents' difficulty and every house rule from rulebook §7. */
export function Lobby() {
  const lang = useStore((s) => s.lang)
  const config = useStore((s) => s.config)
  const startGame = useStore((s) => s.startGame)
  const setShowLobby = useStore((s) => s.setShowLobby)
  const gameId = useStore((s) => s.gameId)
  const last = useStore((s) => s.lastOptions)
  const t = DICTS[lang]
  const [name, setName] = useState(last?.player_name ?? localStorage.getItem('jmi.name') ?? '')
  // the Beginner table became the default (top of the list): move everyone to it once, opponents at Easy
  const [firstBeginner] = useState(() => !localStorage.getItem('jmi.beginner-default'))
  const [opps, setOpps] = useState<string[]>(() => (firstBeginner ? ['easy', 'easy', 'easy'] : last?.opponents ?? ['normal', 'normal', 'normal']))
  const [useLlm, setUseLlm] = useState(last?.use_llm ?? true)
  const [speed, setSpeed] = useState(last?.bot_speed ?? 'normal')
  const [rules, setRules] = useState<Rules>(() => {
    const r = { ...DEFAULT_RULES, ...(last?.rules ?? {}) } as Rules
    if (wasBeginner(r)) Object.assign(r, BEGINNER)
    if (firstBeginner) {
      Object.assign(r, BEGINNER)
      localStorage.setItem('jmi.beginner-default', '1')
    }
    // the stake always starts at the table's suggestion (a remembered rate may belong to another table)
    r.rate = tableRate(r)
    return r
  })
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }))
  const llm = !!config?.llm_available
  // ORAMA 108 fixes these table rules itself (the server enforces them too)
  const orama = rules.ruleset === 'orama108'
  const hk = rules.ruleset === 'hk'
  const mcr = rules.ruleset === 'mcr'
  // Hong Kong and MCR are played without Jokers and set their own table rules
  const beginner = isBeginner(rules)
  const fixedTable = orama || hk || mcr || beginner
  const pickTable = (rs: Rules['ruleset']) => {
    if (rs === 'beginner') setOpps(['easy', 'easy', 'easy'])
    setRules((r) => {
      const n = { ...r, ruleset: rs, ...(rs === 'beginner' ? BEGINNER : TABLE_DEFAULTS[rs]) }
      return { ...n, rate: tableRate(n) }
    })
  }
  // Hong Kong: the limit and the faan table decide how big one hand can get, so the stake follows them
  const setHk = (patch: Partial<Rules>) =>
    setRules((r) => {
      const n = { ...r, ...patch }
      return { ...n, rate: tableRate(n) }
    })
  const topLoss = hk ? hkLimitBase(rules.point_cap ?? 10, rules.hk_spicy ?? 'half') : mcr ? MCR_TOP : null
  const botNames = ['Sari', 'Budi', 'Wayan']

  const start = () => {
    localStorage.setItem('jmi.name', name)
    // gambling: only the winner gains (the Kong-payment option is not offered)
    startGame({ rules: { ...rules, gambling_kong_pay: false }, opponents: opps, use_llm: llm && useLlm, player_name: name.trim() || t.you, bot_speed: speed })
  }

  return (
    <div className="modal-backdrop">
      <div className="modal lobby">
        <div className="lobby-head">
          <h2>{t.newGame}</h2>
          <div className="lobby-head-buttons">
            <GuideButton />
            <InstallButton />
          </div>
        </div>
        {gameId && <p className="lobby-warn">{t.endsCurrent}</p>}
        <OfflineWarn />
        <div className="lobby-grid">
          <div>
            <label>
              {t.yourName}
              <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder={t.you} />
            </label>
            <fieldset>
              <legend>{t.opponents}</legend>
              {botNames.map((n, i) => (
                <div key={i} className="opp-line">
                  <span>{n}</span>
                  <div className="seg">
                    {['easy', 'normal', 'hard'].map((lv) => (
                      <button
                        key={lv}
                        className={opps[i] === lv ? 'on' : ''}
                        onClick={() => setOpps((o) => o.map((x, j) => (j === i ? lv : x)))}
                      >
                        {t.difficulty[lv]}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              <div className="opp-line">
                <span>{t.botSpeed}</span>
                <div className="seg">
                  {['slow', 'normal', 'fast'].map((sp) => (
                    <button key={sp} className={speed === sp ? 'on' : ''} onClick={() => setSpeed(sp)}>
                      {t.speeds[sp]}
                    </button>
                  ))}
                </div>
              </div>
              {/* the standalone build has no server, so no LLM opponent either: no point showing the option */}
              {!STANDALONE && (
                <label className="check">
                  <input type="checkbox" checked={llm && useLlm} disabled={!llm} onChange={(e) => setUseLlm(e.target.checked)} />
                  {llm ? `${t.useLlm} (${config?.llm_model})` : t.llmOff}
                </label>
              )}
            </fieldset>
          </div>
          <fieldset>
            <legend>{t.houseRules}</legend>
            <label>
              {t.ruleset}
              <select value={rules.ruleset} onChange={(e) => pickTable(e.target.value as Rules['ruleset'])}>
                <option value="beginner">{t.rulesets.beginner}</option>
                <option value="orama108">{t.rulesets.orama108}</option>
                <option value="kim_classic">{t.rulesets.kim_classic}</option>
                <option value="hk">{t.rulesets.hk}</option>
                <option value="mcr">{t.rulesets.mcr}</option>
              </select>
            </label>
            {fixedTable && (
              <div className="rate-note">
                {beginner ? (
                  <>
                    <small className="beginner-short">{t.beginnerShort}</small>
                    <details>
                      <summary>{t.beginnerMore}</summary>
                      <small>{t.beginnerFixed}</small>
                    </details>
                  </>
                ) : <small>{orama ? t.oramaFixed : hk ? t.hkFixed : t.mcrFixed}</small>}
              </div>
            )}
            {beginner && (
              <label className="check joker-option">
                <input type="checkbox" checked={rules.use_jokers} onChange={(e) => set('use_jokers', e.target.checked)} />
                <Tile kind={JOKER_KIND} width={30} />
                <span>
                  <b>{t.beginnerJoker}</b>
                  <small>{t.beginnerJokerNote}</small>
                </span>
              </label>
            )}
            {hk ? (
              <>
                <label>
                  {t.minFaan}
                  <select value={rules.min_points} onChange={(e) => set('min_points', Number(e.target.value))}>
                    {[1, 3].map((v) => (
                      <option key={v} value={v}>{t.minOptsHk[v]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.hkCap}
                  <select value={rules.point_cap ?? 10} onChange={(e) => setHk({ point_cap: Number(e.target.value) })}>
                    {[8, 10, 13].map((v) => (
                      <option key={v} value={v}>{t.hkCapOpts[v]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.hkSpicy}
                  <select value={rules.hk_spicy ?? 'half'} onChange={(e) => setHk({ hk_spicy: e.target.value as Rules['hk_spicy'] })}>
                    {Object.entries(t.hkSpicyOpts).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.hkPays}
                  <select value={rules.hk_discard_pays ?? 'all'} onChange={(e) => set('hk_discard_pays', e.target.value as Rules['hk_discard_pays'])}>
                    {Object.entries(t.hkPaysOpts).map(([k, v]) => (
                      <option key={k} value={k}>{v}</option>
                    ))}
                  </select>
                </label>
                {/* variants some Hong Kong tables play, off by default */}
                <label className="check">
                  <input type="checkbox" checked={!!rules.hk_seven_pairs} onChange={(e) => set('hk_seven_pairs', e.target.checked)} />
                  {t.hkSevenPairs}
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!rules.hk_flower_win} onChange={(e) => set('hk_flower_win', e.target.checked)} />
                  {t.hkFlowerWin}
                </label>
                <label className="check">
                  <input type="checkbox" checked={!!rules.hk_flowers_count} onChange={(e) => set('hk_flowers_count', e.target.checked)} />
                  {t.hkFlowersCount}
                </label>
              </>
            ) : !mcr && !beginner && (
              <>
                <label>
                  {t.minPoints}
                  <select value={rules.min_points} onChange={(e) => set('min_points', Number(e.target.value))}>
                    {[0, 3, 5].map((v) => (
                      <option key={v} value={v}>{t.minOpts[v]}</option>
                    ))}
                  </select>
                </label>
                <label>
                  {t.jokerMode}
                  <select value={rules.use_jokers ? 'on' : 'off'} onChange={(e) => set('use_jokers', e.target.value === 'on')}>
                    <option value="on">{t.jokerModes.on}</option>
                    <option value="off">{t.jokerModes.off}</option>
                  </select>
                </label>
              </>
            )}
            {rules.use_jokers && !fixedTable && (
              <label>
                {t.jokerDiscard}
                <select value={rules.kim_discard_rule} onChange={(e) => set('kim_discard_rule', e.target.value as Rules['kim_discard_rule'])}>
                  {Object.entries(t.jokerOpts).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {!fixedTable && (
              <label>
                {t.pointCap}
                <select value={rules.point_cap ?? ''} onChange={(e) => set('point_cap', e.target.value ? Number(e.target.value) : null)}>
                  <option value="">{t.uncapped}</option>
                  <option value="50">50</option>
                  <option value="108">108</option>
                </select>
              </label>
            )}
            {!beginner && (<>
            <label>
              {t.matchMode}
              <select value={rules.match_mode} onChange={(e) => set('match_mode', e.target.value as Rules['match_mode'])}>
                <option value="tournament">{t.tournamentN(mcr ? 16 : 8)}</option>
                <option value="gambling">{t.gambling}</option>
              </select>
            </label>
            {rules.match_mode === 'gambling' && (
              <>
                <label>
                  {t.rate}
                  <input type="number" min={1} max={10000} value={rules.rate} onChange={(e) => set('rate', Math.max(1, Number(e.target.value) || 100))} />
                </label>
                <div className="rate-note">
                  <small>{topLoss ? t.rateHintTable(suggestRate(topLoss), topLoss * rules.rate) : t.rateHint}</small>
                  <small>{hk ? t.rateRuleHk(rules.rate) : mcr ? t.rateRuleMcr(rules.rate) : t.rateRule(rules.rate)}</small>
                  {(hk || mcr) && <small>{hk ? t.rateRefHk : t.rateRefMcr}</small>}
                  <small>{t.freshCoins}</small>
                </div>
              </>
            )}
            </>)}
            {!orama && !mcr && !beginner && (<>
            <label className="check">
              <input type="checkbox" checked={rules.allow_multiple_winners} onChange={(e) => set('allow_multiple_winners', e.target.checked)} />
              {t.multiWin}
            </label>
            <label className="check">
              <input type="checkbox" checked={rules.missed_win_lock} onChange={(e) => set('missed_win_lock', e.target.checked)} />
              {t.missedLock}
            </label>
            {/* gambling never pays Kong points, so this option only applies to tournaments */}
            {rules.match_mode === 'tournament' && !hk && (
              <label className="check">
                <input type="checkbox" checked={rules.kong_paid_on_draw} onChange={(e) => set('kong_paid_on_draw', e.target.checked)} />
                {t.kongOnDraw}
              </label>
            )}
            {!hk && (
              <label className="check">
                <input type="checkbox" checked={rules.added_kong_from_discard} onChange={(e) => set('added_kong_from_discard', e.target.checked)} />
                {t.kongFromDiscard}
              </label>
            )}
            </>)}
          </fieldset>
        </div>
        <div className="modal-buttons">
          {gameId && (
            <button className="btn" onClick={() => setShowLobby(false)}>
              {t.cancel}
            </button>
          )}
          <button className="btn primary big" onClick={start}>
            {t.start}
          </button>
        </div>
      </div>
    </div>
  )
}
