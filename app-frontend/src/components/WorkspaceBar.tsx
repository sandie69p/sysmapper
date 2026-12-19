import { useMemo, useState } from 'react'
import {
  createCustomGroup,
  createMapWorkspace,
  deleteMapPermission,
  deleteMapWorkspace,
  joinCustomGroup,
  upsertMapPermission,
  type CustomGroup,
  type MapCreationScopes,
  type MapPermissions,
  type MapScopeType,
  type MapWorkspace,
} from '../services/workspace'
import type { EveCharacterSession } from '../types/eve'
import { DarkDropdown, type DarkDropdownOption } from './DarkDropdown'
import './WorkspaceBar.css'

interface WorkspaceBarProps {
  activeCharacter: EveCharacterSession | null
  maps: MapWorkspace[]
  groups: CustomGroup[]
  creationScopes: MapCreationScopes
  activeMapId: string
  trackKSpaceGates: boolean
  mapPermissions: MapPermissions
  onSelectMap: (mapId: string) => void
  onToggleTrackKSpaceGates: (nextValue: boolean) => Promise<void>
  onConnectMap: (mapId: string) => Promise<void>
  onDisconnectMap: () => Promise<void>
  onRefreshWorkspaces: () => Promise<void>
  onRefreshPermissions: () => Promise<void>
}

type ModalTab = 'map' | 'create-group' | 'join-group' | 'permissions'

export function WorkspaceBar({
  activeCharacter,
  maps,
  groups,
  creationScopes,
  activeMapId,
  trackKSpaceGates,
  mapPermissions,
  onSelectMap,
  onToggleTrackKSpaceGates,
  onConnectMap,
  onDisconnectMap,
  onRefreshWorkspaces,
  onRefreshPermissions,
}: WorkspaceBarProps) {
  const [modalOpen, setModalOpen] = useState(false)
  const [tab, setTab] = useState<ModalTab>('map')
  const [mapName, setMapName] = useState('')
  const [scopeType, setScopeType] = useState<MapScopeType>('PERSONAL')
  const [selectedGroupId, setSelectedGroupId] = useState('')
  const [groupName, setGroupName] = useState('')
  const [inviteCode, setInviteCode] = useState('')
  const [permTargetInput, setPermTargetInput] = useState('')
  const [permCanView, setPermCanView] = useState(true)
  const [permCanMap, setPermCanMap] = useState(true)
  const [permCanClear, setPermCanClear] = useState(false)
  const [createdInviteCode, setCreatedInviteCode] = useState<string | null>(null)
  const [copiedCode, setCopiedCode] = useState<string | null>(null)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [togglingConnection, setTogglingConnection] = useState(false)
  const [togglingGates, setTogglingGates] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const creatableGroups = useMemo(
    () => groups.filter((g) => Boolean(g.canCreateMaps) || (activeCharacter && g.ownerCharacterId === activeCharacter.characterId)),
    [groups, activeCharacter],
  )
  const canEditSettings = mapPermissions.canManagePermissions || mapPermissions.canClear

  const handleToggleGates = async () => {
    setTogglingGates(true)
    setError(null)
    try {
      await onToggleTrackKSpaceGates(!trackKSpaceGates)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore impostazioni mappa')
    } finally {
      setTogglingGates(false)
    }
  }

  const groupedMaps = useMemo(() => {
    const byScope: Record<MapScopeType, MapWorkspace[]> = {
      PERSONAL: [],
      CORP: [],
      ALLIANCE: [],
      CUSTOM: [],
    }
    for (const m of maps) {
      byScope[m.scopeType]?.push(m)
    }
    return byScope
  }, [maps])

  const dropdownOptions = useMemo<DarkDropdownOption[]>(() => {
    const opts: DarkDropdownOption[] = []
    for (const m of groupedMaps.PERSONAL) {
      opts.push({ value: m.id, label: m.name, group: 'PERSONAL' })
    }
    for (const m of groupedMaps.CORP) {
      opts.push({ value: m.id, label: m.name, group: 'CORP' })
    }
    for (const m of groupedMaps.ALLIANCE) {
      opts.push({ value: m.id, label: m.name, group: 'ALLEANZA' })
    }
    for (const m of groupedMaps.CUSTOM) {
      const label = m.groupName && m.groupName !== m.name ? `${m.name} (${m.groupName})` : m.name
      opts.push({ value: m.id, label, group: 'GRUPPI' })
    }
    if (opts.length === 0) {
      opts.push({ value: activeMapId, label: 'Default (Personal)', group: 'PERSONAL' })
    }
    return opts
  }, [groupedMaps, activeMapId])

  const activeMap = useMemo(() => maps.find((m) => m.id === activeMapId) ?? null, [maps, activeMapId])
  const isPersonalDefault = activeMapId === 'default' || activeMapId.startsWith('personal:')
  const isConnectedToActiveMap = Boolean(activeCharacter && activeCharacter.connectedMapId === activeMapId)
  const canDeleteActiveMap =
    Boolean(activeCharacter) &&
    !isPersonalDefault &&
    Boolean(activeMap?.canDelete || mapPermissions.canDelete)

  const handleToggleConnection = async () => {
    if (!activeCharacter) return
    setTogglingConnection(true)
    setError(null)
    try {
      if (isConnectedToActiveMap) {
        await onDisconnectMap()
      } else {
        await onConnectMap(activeMapId)
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore connessione mappa')
    } finally {
      setTogglingConnection(false)
    }
  }

  const handleDeleteMap = async () => {
    if (!activeCharacter || !canDeleteActiveMap) return
    setSubmitting(true)
    setError(null)
    try {
      await deleteMapWorkspace(activeMapId, activeCharacter.characterId)
      setConfirmDeleteOpen(false)
      await onRefreshWorkspaces()
      onSelectMap('default')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore eliminazione mappa')
    } finally {
      setSubmitting(false)
    }
  }

  const openModal = () => {
    setError(null)
    setCreatedInviteCode(null)
    setScopeType('PERSONAL')
    setSelectedGroupId((curr) => (creatableGroups.some((g) => g.id === curr) ? curr : creatableGroups[0]?.id || ''))
    setTab((curr) => (curr === 'permissions' && !mapPermissions.canManagePermissions ? 'map' : curr))
    setModalOpen(true)
  }

  const copyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code)
      setCopiedCode(code)
      window.setTimeout(() => setCopiedCode((curr) => (curr === code ? null : curr)), 1800)
    } catch {
      // ignore clipboard errors
    }
  }

  const handleCreateMap = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCharacter || !mapName.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      let scopeId = String(activeCharacter.characterId)
      if (scopeType === 'CORP') {
        if (!activeCharacter.corporationId) throw new Error('Corporation ID non ancora disponibile')
        scopeId = String(activeCharacter.corporationId)
      } else if (scopeType === 'ALLIANCE') {
        if (!activeCharacter.allianceId) throw new Error('Il personaggio non appartiene a nessuna alleanza')
        scopeId = String(activeCharacter.allianceId)
      } else if (scopeType === 'CUSTOM') {
        const gid = selectedGroupId || creatableGroups[0]?.id
        if (!gid) throw new Error('Non hai gruppi in cui puoi creare mappe')
        scopeId = gid
      }

      const created = await createMapWorkspace({
        name: mapName.trim(),
        ownerCharacterId: activeCharacter.characterId,
        scopeType,
        scopeId,
      })
      setMapName('')
      await onRefreshWorkspaces()
      onSelectMap(created.id)
      setModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore creazione mappa')
    } finally {
      setSubmitting(false)
    }
  }

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCharacter || !groupName.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      const created = await createCustomGroup({
        name: groupName.trim(),
        ownerCharacterId: activeCharacter.characterId,
      })
      setGroupName('')
      setCreatedInviteCode(created.inviteCode)
      await onRefreshWorkspaces()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore creazione gruppo')
    } finally {
      setSubmitting(false)
    }
  }

  const handleJoinGroup = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCharacter || !inviteCode.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      await joinCustomGroup({
        inviteCode: inviteCode.trim().toUpperCase(),
        characterId: activeCharacter.characterId,
      })
      setInviteCode('')
      await onRefreshWorkspaces()
      setModalOpen(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Codice invito non valido')
    } finally {
      setSubmitting(false)
    }
  }

  const handleSavePermission = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!activeCharacter || !permTargetInput.trim()) return
    setSubmitting(true)
    setError(null)
    try {
      const raw = permTargetInput.trim()
      const numericId = /^\d+$/.test(raw) ? Number(raw) : undefined
      await upsertMapPermission(activeMapId, {
        grantedByCharacterId: activeCharacter.characterId,
        ...(numericId ? { characterId: numericId } : { characterName: raw }),
        canView: permCanView,
        canMap: permCanMap,
        canClear: permCanClear,
      })
      setPermTargetInput('')
      await onRefreshPermissions()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore salvataggio permessi')
    } finally {
      setSubmitting(false)
    }
  }

  const handleRemovePermission = async (targetCharacterId: number) => {
    if (!activeCharacter) return
    setSubmitting(true)
    setError(null)
    try {
      await deleteMapPermission(activeMapId, targetCharacterId, activeCharacter.characterId)
      await onRefreshPermissions()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Errore rimozione permesso')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <>
      <div className="eve-auth-pill" title="Mappa / Workspace attivo">
        <DarkDropdown
          ariaLabel="Seleziona mappa o workspace"
          value={activeMapId}
          options={dropdownOptions}
          onChange={onSelectMap}
        />
        {activeCharacter && (
          <button
            type="button"
            className="eve-auth-add"
            onClick={openModal}
            title="Gestisci mappe e gruppi"
          >
            +
          </button>
        )}
        {canDeleteActiveMap && (
          <button
            type="button"
            className="eve-auth-disconnect"
            onClick={() => {
              setError(null)
              setConfirmDeleteOpen(true)
            }}
            title="Elimina mappa corrente"
            aria-label="Elimina mappa corrente"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M3 6h18" />
              <path d="M8 6V4h8v2" />
              <path d="M6 6l1 14h10l1-14" />
            </svg>
          </button>
        )}
      </div>

      {activeCharacter && (
        <button
          type="button"
          className={`workspace-connect-btn${isConnectedToActiveMap ? ' workspace-connect-btn--connected' : ''}`}
          onClick={() => void handleToggleConnection()}
          disabled={togglingConnection}
          title={
            isConnectedToActiveMap
              ? 'Disconnetti il tracking da questa mappa'
              : 'Connetti il tuo pilota a questa mappa per inviare i salti'
          }
        >
          <span
            className={`eve-auth-dot ${isConnectedToActiveMap ? 'eve-auth-dot--online' : 'eve-auth-dot--offline'}`}
          />
          {togglingConnection ? '...' : isConnectedToActiveMap ? 'Disconnect' : 'Connect'}
        </button>
      )}

      {canEditSettings && (
        <button
          type="button"
          className={`workspace-connect-btn${trackKSpaceGates ? ' workspace-connect-btn--connected' : ''}`}
          onClick={() => void handleToggleGates()}
          disabled={togglingGates}
          title="Attiva o disattiva il tracciamento automatico dei salti stargate K-Space → K-Space"
        >
          K-Space Gates: {trackKSpaceGates ? 'ON' : 'OFF'}
        </button>
      )}

      {confirmDeleteOpen && activeCharacter && (
        <div
          className="workspace-modal-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setConfirmDeleteOpen(false)}
        >
          <div className="workspace-modal" onClick={(e) => e.stopPropagation()}>
            <div className="workspace-modal__header">
              <span className="workspace-modal__title">Elimina mappa</span>
              <button type="button" className="workspace-modal__close" onClick={() => setConfirmDeleteOpen(false)}>
                ×
              </button>
            </div>
            <p style={{ margin: '0 0 14px', fontSize: 12.5, color: '#9ca3af', lineHeight: 1.5 }}>
              Vuoi eliminare definitivamente <strong style={{ color: '#f3f4f6' }}>{activeMap?.name ?? activeMapId}</strong> e
              tutti i suoi sistemi e collegamenti?
            </p>
            {error && <div className="workspace-modal__error" style={{ marginBottom: 10 }}>{error}</div>}
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button
                type="button"
                className="workspace-modal__copy-btn"
                onClick={() => setConfirmDeleteOpen(false)}
                disabled={submitting}
              >
                Annulla
              </button>
              <button
                type="button"
                className="workspace-modal__submit"
                style={{ background: '#dc2626', color: '#ffffff', marginTop: 0 }}
                onClick={() => void handleDeleteMap()}
                disabled={submitting}
              >
                {submitting ? 'Eliminazione...' : 'Elimina Mappa'}
              </button>
            </div>
          </div>
        </div>
      )}

      {modalOpen && activeCharacter && (
        <div
          className="workspace-modal-backdrop"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => setModalOpen(false)}
        >
          <div className="workspace-modal" onClick={(e) => e.stopPropagation()}>
            <div className="workspace-modal__header">
              <span className="workspace-modal__title">Mappe e Gruppi</span>
              <button type="button" className="workspace-modal__close" onClick={() => setModalOpen(false)}>
                ×
              </button>
            </div>

            <div className="workspace-modal__tabs">
              <button
                type="button"
                className={`workspace-modal__tab${tab === 'map' ? ' workspace-modal__tab--active' : ''}`}
                onClick={() => { setTab('map'); setError(null) }}
              >
                Nuova Mappa
              </button>
              <button
                type="button"
                className={`workspace-modal__tab${tab === 'create-group' ? ' workspace-modal__tab--active' : ''}`}
                onClick={() => { setTab('create-group'); setError(null) }}
              >
                Nuovo Gruppo
              </button>
              <button
                type="button"
                className={`workspace-modal__tab${tab === 'join-group' ? ' workspace-modal__tab--active' : ''}`}
                onClick={() => { setTab('join-group'); setError(null) }}
              >
                Unisciti
              </button>
              {mapPermissions.canManagePermissions && (
                <button
                  type="button"
                  className={`workspace-modal__tab${tab === 'permissions' ? ' workspace-modal__tab--active' : ''}`}
                  onClick={() => { setTab('permissions'); setError(null) }}
                >
                  Permessi
                </button>
              )}
            </div>

            {error && <div className="workspace-modal__error">{error}</div>}

            {tab === 'map' && (
              <form className="workspace-modal__form" onSubmit={handleCreateMap}>
                <div className="workspace-modal__field">
                  <label>Nome mappa</label>
                  <input
                    type="text"
                    value={mapName}
                    onChange={(e) => setMapName(e.target.value)}
                    placeholder="es. Home Chain, Op Fleet..."
                    required
                  />
                </div>
                <div className="workspace-modal__field">
                  <label>Ambito (Scope)</label>
                  <select value={scopeType} onChange={(e) => setScopeType(e.target.value as MapScopeType)}>
                    <option value="PERSONAL">Personal (solo tu)</option>
                    {creationScopes.corp && activeCharacter.corporationId && (
                      <option value="CORP">Corp</option>
                    )}
                    {creationScopes.alliance && activeCharacter.allianceId && (
                      <option value="ALLIANCE">Alliance</option>
                    )}
                    {creatableGroups.length > 0 && (
                      <option value="CUSTOM">Custom Group</option>
                    )}
                  </select>
                </div>
                {scopeType === 'CUSTOM' && creatableGroups.length > 0 && (
                  <div className="workspace-modal__field">
                    <label>Gruppo</label>
                    <select
                      value={selectedGroupId || creatableGroups[0]?.id || ''}
                      onChange={(e) => setSelectedGroupId(e.target.value)}
                    >
                      {creatableGroups.map((g) => (
                        <option key={g.id} value={g.id}>{g.name}</option>
                      ))}
                    </select>
                  </div>
                )}
                <button type="submit" className="workspace-modal__submit" disabled={submitting || !mapName.trim()}>
                  {submitting ? 'Creazione...' : 'Crea Mappa'}
                </button>
              </form>
            )}

            {tab === 'create-group' && (
              <form className="workspace-modal__form" onSubmit={handleCreateGroup}>
                <div className="workspace-modal__field">
                  <label>Nome gruppo custom</label>
                  <input
                    type="text"
                    value={groupName}
                    onChange={(e) => setGroupName(e.target.value)}
                    placeholder="es. Wormhole Scouts"
                    required
                  />
                </div>
                <button type="submit" className="workspace-modal__submit" disabled={submitting || !groupName.trim()}>
                  {submitting ? 'Creazione...' : 'Crea Gruppo'}
                </button>

                {createdInviteCode && (
                  <div className="workspace-modal__invite-box">
                    <span>Invito: <strong className="workspace-modal__invite-code">{createdInviteCode}</strong></span>
                    <button
                      type="button"
                      className="workspace-modal__copy-btn"
                      onClick={() => void copyCode(createdInviteCode)}
                    >
                      {copiedCode === createdInviteCode ? 'Copiato!' : 'Copia'}
                    </button>
                  </div>
                )}
              </form>
            )}

            {tab === 'join-group' && (
              <form className="workspace-modal__form" onSubmit={handleJoinGroup}>
                <div className="workspace-modal__field">
                  <label>Codice invito</label>
                  <input
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value.toUpperCase())}
                    placeholder="es. ABCD1234"
                    required
                  />
                </div>
                <button type="submit" className="workspace-modal__submit" disabled={submitting || !inviteCode.trim()}>
                  {submitting ? 'Accesso...' : 'Unisciti al Gruppo'}
                </button>
              </form>
            )}

            {tab === 'permissions' && mapPermissions.canManagePermissions && (
              <div className="workspace-modal__form">
                <form className="workspace-modal__form" onSubmit={handleSavePermission}>
                  <div className="workspace-modal__field">
                    <label>Pilota (Nome o ID)</label>
                    <input
                      type="text"
                      value={permTargetInput}
                      onChange={(e) => setPermTargetInput(e.target.value)}
                      placeholder="es. Pilot Name o 12345678"
                      required
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 12, fontSize: 12, color: '#d1d5db' }}>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input type="checkbox" checked={permCanView} onChange={(e) => setPermCanView(e.target.checked)} />
                      View
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input type="checkbox" checked={permCanMap} onChange={(e) => setPermCanMap(e.target.checked)} />
                      Map
                    </label>
                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 5, cursor: 'pointer' }}>
                      <input type="checkbox" checked={permCanClear} onChange={(e) => setPermCanClear(e.target.checked)} />
                      Clear
                    </label>
                  </div>
                  <button type="submit" className="workspace-modal__submit" disabled={submitting || !permTargetInput.trim()}>
                    {submitting ? 'Salvataggio...' : 'Salva Permessi'}
                  </button>
                </form>

                {mapPermissions.permissions.length > 0 && (
                  <div className="workspace-modal__groups">
                    <span className="workspace-modal__groups-title">Permessi mappa</span>
                    {mapPermissions.permissions.map((p) => (
                      <div key={p.characterId} className="workspace-modal__invite-box">
                        <span>
                          {p.characterName}{' '}
                          <small style={{ color: '#9ca3af' }}>
                            ({[p.canView ? 'View' : null, p.canMap ? 'Map' : null, p.canClear ? 'Clear' : null].filter(Boolean).join(', ') || 'Nessuno'})
                          </small>
                        </span>
                        <button
                          type="button"
                          className="workspace-modal__copy-btn"
                          disabled={submitting}
                          onClick={() => void handleRemovePermission(p.characterId)}
                          title="Rimuovi permessi"
                        >
                          Rimuovi
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {groups.length > 0 && (
              <div className="workspace-modal__groups">
                <span className="workspace-modal__groups-title">I tuoi gruppi</span>
                {groups.map((g) => (
                  <div key={g.id} className="workspace-modal__invite-box">
                    <span>{g.name}</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span className="workspace-modal__invite-code">{g.inviteCode}</span>
                      <button
                        type="button"
                        className="workspace-modal__copy-btn"
                        onClick={() => void copyCode(g.inviteCode)}
                      >
                        {copiedCode === g.inviteCode ? 'Copiato!' : 'Copia'}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  )
}
