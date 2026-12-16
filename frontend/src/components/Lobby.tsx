import { useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import type { Rules } from '../types'

const DEFAULT_RULES: Rules = {
  ruleset: 'kim_classic',
  use_jokers: true,
  min_points: 5,
  kim_discard_rule: 'locked',
  point_cap: null,
  allow_multiple_winners: false,
  missed_win_lock: false,
  kong_paid_on_draw: false,
  added_kong_from_discard: false,
  match_mode: 'tournament',
  tournament_settlement: 'orama',
  games_per_match: 8,
  rate: 100,
  gambling_kong_pay: false,
  claim_timeout_s: 10,
}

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
  const [opps, setOpps] = useState<string[]>(last?.opponents ?? ['normal', 'normal', 'normal'])
  const [useLlm, setUseLlm] = useState(last?.use_llm ?? true)
  const [speed, setSpeed] = useState(last?.bot_speed ?? 'normal')
  const [rules, setRules] = useState<Rules>(() => {
    const r = { ...DEFAULT_RULES, ...(last?.rules ?? {}) } as Rules
    // 50 was the old default: a remembered 50 most likely was never chosen, so move it to the new 100
    if (r.rate === 50) r.rate = DEFAULT_RULES.rate
    return r
  })
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }))
  const llm = !!config?.llm_available
  // ORAMA 108 fixes these table rules itself (the server enforces them too)
  const orama = rules.ruleset === 'orama108'
  const botNames = ['Sari', 'Budi', 'Wayan']

  const start = () => {
    localStorage.setItem('jmi.name', name)
    // gambling: only the winner gains (the Kong-payment option is not offered)
    startGame({ rules: { ...rules, gambling_kong_pay: false }, opponents: opps, use_llm: llm && useLlm, player_name: name.trim() || t.you, bot_speed: speed })
  }

  return (
    <div className="modal-backdrop">
      <div className="modal lobby">
        <h2>{t.newGame}</h2>
        {gameId && <p className="lobby-warn">{t.endsCurrent}</p>}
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
              <label className="check">
                <input type="checkbox" checked={llm && useLlm} disabled={!llm} onChange={(e) => setUseLlm(e.target.checked)} />
                {llm ? `${t.useLlm} (${config?.llm_model})` : t.llmOff}
              </label>
            </fieldset>
          </div>
          <fieldset>
            <legend>{t.houseRules}</legend>
            <label>
              {t.ruleset}
              <select value={rules.ruleset} onChange={(e) => set('ruleset', e.target.value as Rules['ruleset'])}>
                <option value="kim_classic">{t.rulesets.kim_classic}</option>
                <option value="orama108">{t.rulesets.orama108}</option>
              </select>
            </label>
            {orama && (
              <div className="rate-note">
                <small>{t.oramaFixed}</small>
              </div>
            )}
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
            {rules.use_jokers && !orama && (
              <label>
                {t.jokerDiscard}
                <select value={rules.kim_discard_rule} onChange={(e) => set('kim_discard_rule', e.target.value as Rules['kim_discard_rule'])}>
                  {Object.entries(t.jokerOpts).map(([k, v]) => (
                    <option key={k} value={k}>{v}</option>
                  ))}
                </select>
              </label>
            )}
            {!orama && (
              <label>
                {t.pointCap}
                <select value={rules.point_cap ?? ''} onChange={(e) => set('point_cap', e.target.value ? Number(e.target.value) : null)}>
                  <option value="">{t.uncapped}</option>
                  <option value="50">50</option>
                  <option value="108">108</option>
                </select>
              </label>
            )}
            <label>
              {t.matchMode}
              <select value={rules.match_mode} onChange={(e) => set('match_mode', e.target.value as Rules['match_mode'])}>
                <option value="tournament">{t.tournament}</option>
                <option value="gambling">{t.gambling}</option>
              </select>
            </label>
            {rules.match_mode === 'tournament' ? (
              <label>
                {t.settlement}
                <select value={rules.tournament_settlement} onChange={(e) => set('tournament_settlement', e.target.value as Rules['tournament_settlement'])}>
                  <option value="orama">{t.orama}</option>
                  <option value="zero_sum">{t.zeroSum}</option>
                </select>
              </label>
            ) : (
              <>
                <label>
                  {t.rate}
                  <input type="number" min={1} max={10000} value={rules.rate} onChange={(e) => set('rate', Math.max(1, Number(e.target.value) || 100))} />
                </label>
                <div className="rate-note">
                  <small>{t.rateHint}</small>
                  <small>{t.rateRule(rules.rate)}</small>
                  <small>{t.freshCoins}</small>
                </div>
              </>
            )}
            <label>
              {t.claimTimer}
              <input type="number" min={3} max={60} value={rules.claim_timeout_s} onChange={(e) => set('claim_timeout_s', Number(e.target.value) || 10)} />
            </label>
            {!orama && (<>
            <label className="check">
              <input type="checkbox" checked={rules.allow_multiple_winners} onChange={(e) => set('allow_multiple_winners', e.target.checked)} />
              {t.multiWin}
            </label>
            <label className="check">
              <input type="checkbox" checked={rules.missed_win_lock} onChange={(e) => set('missed_win_lock', e.target.checked)} />
              {t.missedLock}
            </label>
            {/* gambling never pays Kong points, so this option only applies to tournaments */}
            {rules.match_mode === 'tournament' && (
              <label className="check">
                <input type="checkbox" checked={rules.kong_paid_on_draw} onChange={(e) => set('kong_paid_on_draw', e.target.checked)} />
                {t.kongOnDraw}
              </label>
            )}
            <label className="check">
              <input type="checkbox" checked={rules.added_kong_from_discard} onChange={(e) => set('added_kong_from_discard', e.target.checked)} />
              {t.kongFromDiscard}
            </label>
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
