import { useState } from 'react'
import { useStore } from '../store'
import { DICTS } from '../i18n'
import type { Rules } from '../types'

const DEFAULT_RULES: Rules = {
  min_points: 5,
  kim_discard_rule: 'locked',
  point_cap: null,
  discard_payout_mode: 'single',
  allow_multiple_winners: false,
  missed_win_lock: false,
  kong_paid_on_draw: false,
  match_mode: 'tournament',
  tournament_settlement: 'zero_sum',
  games_per_match: 8,
  casual_rounds: 2,
  base_stake: 100,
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
  const [rules, setRules] = useState<Rules>({ ...DEFAULT_RULES, ...(last?.rules ?? {}) } as Rules)
  const set = <K extends keyof Rules>(k: K, v: Rules[K]) => setRules((r) => ({ ...r, [k]: v }))
  const llm = !!config?.llm_available

  const start = () => {
    localStorage.setItem('jmi.name', name)
    startGame({ rules, opponents: opps, use_llm: llm && useLlm, player_name: name.trim() || t.you, bot_speed: speed })
  }

  return (
    <div className="modal-backdrop">
      <div className="modal lobby">
        <h2>{t.newGame}</h2>
        <div className="lobby-grid">
          <div>
            <label>
              {t.yourName}
              <input value={name} maxLength={20} onChange={(e) => setName(e.target.value)} placeholder={t.you} />
            </label>
            <fieldset>
              <legend>{t.opponents}</legend>
              {['Sari', 'Budi', 'Wayan'].map((n, i) => (
                <div key={n} className="opp-line">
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
              {t.minPoints}
              <select value={rules.min_points} onChange={(e) => set('min_points', Number(e.target.value))}>
                {[0, 3, 5].map((v) => (
                  <option key={v} value={v}>{t.minOpts[v]}</option>
                ))}
              </select>
            </label>
            <label>
              {t.jokerDiscard}
              <select value={rules.kim_discard_rule} onChange={(e) => set('kim_discard_rule', e.target.value as Rules['kim_discard_rule'])}>
                {Object.entries(t.jokerOpts).map(([k, v]) => (
                  <option key={k} value={k}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              {t.pointCap}
              <select value={rules.point_cap ?? ''} onChange={(e) => set('point_cap', e.target.value ? Number(e.target.value) : null)}>
                <option value="">{t.uncapped}</option>
                <option value="50">50</option>
                <option value="108">108</option>
              </select>
            </label>
            <label>
              {t.matchMode}
              <select value={rules.match_mode} onChange={(e) => set('match_mode', e.target.value as Rules['match_mode'])}>
                <option value="tournament">{t.tournament}</option>
                <option value="casual">{t.casual}</option>
              </select>
            </label>
            {rules.match_mode === 'tournament' ? (
              <label>
                {t.settlement}
                <select value={rules.tournament_settlement} onChange={(e) => set('tournament_settlement', e.target.value as Rules['tournament_settlement'])}>
                  <option value="zero_sum">{t.zeroSum}</option>
                  <option value="orama">{t.orama}</option>
                </select>
              </label>
            ) : (
              <label>
                {t.payout}
                <select value={rules.discard_payout_mode} onChange={(e) => set('discard_payout_mode', e.target.value as Rules['discard_payout_mode'])}>
                  <option value="single">{t.single}</option>
                  <option value="split">{t.split}</option>
                </select>
              </label>
            )}
            <label>
              {t.claimTimer}
              <input type="number" min={3} max={60} value={rules.claim_timeout_s} onChange={(e) => set('claim_timeout_s', Number(e.target.value) || 10)} />
            </label>
            <label className="check">
              <input type="checkbox" checked={rules.allow_multiple_winners} onChange={(e) => set('allow_multiple_winners', e.target.checked)} />
              {t.multiWin}
            </label>
            <label className="check">
              <input type="checkbox" checked={rules.missed_win_lock} onChange={(e) => set('missed_win_lock', e.target.checked)} />
              {t.missedLock}
            </label>
            <label className="check">
              <input type="checkbox" checked={rules.kong_paid_on_draw} onChange={(e) => set('kong_paid_on_draw', e.target.checked)} />
              {t.kongOnDraw}
            </label>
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
