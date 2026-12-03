'use client';

/**
 * Security Panel Component
 * 
 * People's control panel: the start key, the wait before watching starts,
 * the number of people allowed in view and the alert mode.
 * 
 * @module components/SecurityPanel
 */

import { useState, useEffect, useCallback, useRef, useId, type MouseEvent } from 'react';
import {
  IconShield,
  IconShieldCheck,
  IconAlertTriangle,
  IconBell,
  IconBellOff,
  IconVolume2,
  IconVolumeX,
  IconSettings,
  IconPlus,
  IconTrash,
  IconChevronDown,
  IconChevronUp,
} from './icons';
import { peopleInView } from '../lib/alert-pictures/words';
import { useSecurityStore, AlertMode, getAlertModeLabel, getArmingStateLabel, START_WAIT_CHOICES } from '../stores/security-store';
import { getTTSManager, PRESET_MESSAGES } from '../lib/tts-alerts';

// =============================================================================
// Sub-Components
// =============================================================================

interface PersonCountSliderProps {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}

function PersonCountSlider({ value, onChange, disabled }: PersonCountSliderProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <span className="type-label text-slate-300">Allowed Persons</span>
        <span className="type-numeral text-emerald-400">{value}</span>
      </div>
      <input
        type="range"
        min={0}
        max={10}
        value={value}
        onChange={(e) => onChange(parseInt(e.target.value))}
        disabled={disabled}
        className="w-full h-2 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-emerald-500 disabled:opacity-50"
      />
      <div className="flex justify-between type-word text-slate-500">
        <span>0 (Empty room)</span>
        <span>10 (Crowded)</span>
      </div>
      <p className="type-word text-slate-500">
        Alerts above {peopleInView(value)}.
      </p>
    </div>
  );
}

interface AlertModeToggleProps {
  value: AlertMode;
  onChange: (mode: AlertMode) => void;
  disabled?: boolean;
}

function AlertModeToggle({ value, onChange, disabled }: AlertModeToggleProps) {
  return (
    <div className="space-y-3">
      <span className="type-label text-slate-300">Alert Mode</span>
      <div className="grid grid-cols-2 gap-3">
        <button
          onClick={() => onChange('extreme')}
          disabled={disabled}
          className={`p-4 rounded-lg border-2 transition-all ${
            value === 'extreme'
              ? 'border-red-500 bg-red-500/20 text-red-400'
              : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <IconAlertTriangle size={24} className="mx-auto mb-2" />
          <div className="type-label">Extreme</div>
          <div className="type-word mt-1 opacity-75">
            Sirens, TTS, Flash
          </div>
        </button>
        <button
          onClick={() => onChange('silent')}
          disabled={disabled}
          className={`p-4 rounded-lg border-2 transition-all ${
            value === 'silent'
              ? 'border-blue-500 bg-blue-500/20 text-blue-400'
              : 'border-slate-700 bg-slate-800/50 text-slate-400 hover:border-slate-600'
          } ${disabled ? 'opacity-50 cursor-not-allowed' : ''}`}
        >
          <IconBellOff size={24} className="mx-auto mb-2" />
          <div className="type-label">Silent</div>
          <div className="type-word mt-1 opacity-75">
            Record only
          </div>
        </button>
      </div>
    </div>
  );
}

/** The line beside the wait, on why there is one. */
export const START_WAIT_LINE = 'Watching starts after a short wait so you can step out of view.';

interface ArmButtonProps {
  armingState: 'disarmed' | 'arming' | 'armed' | 'triggered';
  armingTimeRemaining: number;
  /** Given the key that was pressed, so a question before the watch can return focus to it. */
  onArm: (opener: HTMLElement) => void;
  onDisarm: () => void;
  /** Ends the wait and starts watching at once. */
  onArmNow: () => void;
  /** Why watching cannot start yet; stopping always stays possible. */
  armBlockedReason?: string;
}

/**
 * The start key. It reads Start watching; during the wait, "Starting in N s"
 * (pressed, it stops the wait) beside Start now, with one line on why the
 * wait is there; while watching, Stop; while an alert sounds, Stop alert.
 */
function ArmButton({ armingState, armingTimeRemaining, onArm, onDisarm, onArmNow, armBlockedReason }: ArmButtonProps) {
  const isArmed = armingState === 'armed' || armingState === 'triggered';
  const isArming = armingState === 'arming';
  const armBlocked = !isArmed && !isArming && Boolean(armBlockedReason);
  const reasonId = useId();
  const waitLineId = useId();

  // One key through every state, so the focus stays on it as it changes from
  // Start watching to the wait key and then to Stop.
  const mainRef = useRef<HTMLButtonElement>(null);

  const getButtonStyle = () => {
    switch (armingState) {
      case 'disarmed':
        return 'py-6 px-8 type-start bg-emerald-600 hover:bg-emerald-700 text-white';
      case 'arming':
        return 'py-3 px-3 type-key bg-yellow-600 hover:bg-yellow-700 text-black';
      case 'armed':
        return 'py-6 px-8 type-start bg-red-600 hover:bg-red-700 text-white';
      case 'triggered':
        return 'py-6 px-8 type-start bg-red-600 text-white animate-pulse ring-4 ring-red-400';
      default:
        return 'py-6 px-8 type-start bg-slate-600 text-white';
    }
  };

  const getButtonText = () => {
    switch (armingState) {
      case 'arming':
        return `Starting in ${armingTimeRemaining} s`;
      case 'armed':
        return 'Stop';
      case 'triggered':
        return 'Stop alert';
      default:
        return 'Start watching';
    }
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (isArmed || isArming) {
      onDisarm();
    } else if (!armBlocked) {
      onArm(event.currentTarget);
    }
  };

  // Start now goes away as the watch starts: the focus moves to the key, which reads Stop.
  const startNow = () => {
    onArmNow();
    mainRef.current?.focus();
  };

  // The same when the wait runs out while Start now has the focus. React lets
  // go of the key's ref before it takes the key out of the page, so the focus
  // can still be read there; a focus on any other control stays where it is.
  const startNowKey = useRef<HTMLButtonElement | null>(null);
  const focusMain = useRef(false);
  const startNowRef = useCallback((key: HTMLButtonElement | null) => {
    if (!key && startNowKey.current && document.activeElement === startNowKey.current) focusMain.current = true;
    startNowKey.current = key;
  }, []);
  useEffect(() => {
    if (isArming || !focusMain.current) return;
    focusMain.current = false;
    mainRef.current?.focus();
  }, [isArming]);

  return (
    <div>
      <div className="flex items-stretch gap-2">
        <button
          ref={mainRef}
          onClick={handleClick}
          disabled={armBlocked}
          aria-label={isArming ? `Starting in ${armingTimeRemaining} s, press to stop` : undefined}
          aria-describedby={isArming ? waitLineId : armBlocked ? reasonId : undefined}
          className={`flex-1 min-w-0 min-h-[44px] rounded-xl transition-all disabled:cursor-not-allowed disabled:opacity-50 ${getButtonStyle()}`}
        >
          {isArming ? (
            getButtonText()
          ) : (
            <div className="flex items-center justify-center gap-3">
              {armingState === 'triggered' ? (
                <IconAlertTriangle size={28} className="animate-bounce" />
              ) : isArmed ? (
                <IconShieldCheck size={28} />
              ) : (
                <IconShield size={28} />
              )}
              {getButtonText()}
            </div>
          )}
        </button>
        {isArming && (
          <button
            ref={startNowRef}
            onClick={startNow}
            className="shrink-0 min-h-[44px] py-3 px-4 rounded-xl type-key whitespace-nowrap bg-emerald-600 hover:bg-emerald-700 text-white transition-colors"
          >
            Start now
          </button>
        )}
      </div>
      {isArming && <p id={waitLineId} className="mt-2 type-body text-slate-300">{START_WAIT_LINE}</p>}
      {armBlocked && (
        <p id={reasonId} className="mt-2 type-word text-amber-300">{armBlockedReason}</p>
      )}
    </div>
  );
}

interface StartWaitChoiceProps {
  value: number;
  onChange: (seconds: number) => void;
  disabled?: boolean;
}

/**
 * People's setting for the wait before watching starts: 0, 10, 30 or 60
 * seconds, in one row. Native radios, so the arrow keys move between them.
 */
function StartWaitChoice({ value, onChange, disabled }: StartWaitChoiceProps) {
  const labelId = useId();
  // Each panel's group has a name of its own (the page and its settings sheet each show one).
  const name = useId();
  return (
    <div className="space-y-3">
      <span id={labelId} className="type-label text-slate-300">Wait before watching starts</span>
      <div role="radiogroup" aria-labelledby={labelId} className="grid grid-cols-4 gap-2">
        {START_WAIT_CHOICES.map((seconds) => {
          const chosen = value === seconds;
          return (
            <label
              key={seconds}
              className={`relative flex items-center justify-center min-h-[44px] px-1 rounded-lg border-2 whitespace-nowrap transition-colors focus-within:ring-2 focus-within:ring-emerald-400 focus-within:ring-offset-2 focus-within:ring-offset-slate-900 ${
                chosen
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300 type-key'
                  : 'border-slate-700 bg-slate-800/50 text-slate-300 hover:border-slate-600 type-key-rest'
              } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
            >
              <input
                type="radio"
                name={name}
                value={seconds}
                checked={chosen}
                onChange={() => onChange(seconds)}
                disabled={disabled}
                className="sr-only"
              />
              <span>{seconds} s</span>
            </label>
          );
        })}
      </div>
      <p className="type-word text-slate-400">
        {value === 0 ? 'Watching starts as soon as you press Start watching.' : 'Start now skips the wait.'}
      </p>
    </div>
  );
}

interface StatusIndicatorProps {
  armingState: 'disarmed' | 'arming' | 'armed' | 'triggered';
  currentPersonCount: number;
  allowedPersons: number;
}

function StatusIndicator({ armingState, currentPersonCount, allowedPersons }: StatusIndicatorProps) {
  const isExcess = currentPersonCount > allowedPersons;
  
  const getStatusColor = () => {
    switch (armingState) {
      case 'triggered':
        return 'text-red-500';
      case 'armed':
        return isExcess ? 'text-red-500' : 'text-emerald-500';
      case 'arming':
        return 'text-yellow-500';
      default:
        return 'text-slate-500';
    }
  };

  return (
    <div className="grid grid-cols-2 gap-4">
      <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-label text-slate-500 mb-1">Status</div>
        <div className={`type-entry ${getStatusColor()}`}>
          {getArmingStateLabel(armingState)}
        </div>
      </div>
      <div className="p-4 bg-slate-800/50 rounded-lg border border-slate-700">
        <div className="type-label text-slate-500 mb-1">People in view / allowed</div>
        <div className={`type-entry ${isExcess ? 'text-red-500' : 'text-emerald-500'}`}>
          {currentPersonCount} / {allowedPersons}
        </div>
      </div>
    </div>
  );
}

interface CustomMessageEditorProps {
  messages: string[];
  onAdd: (message: string) => void;
  onRemove: (index: number) => void;
}

function CustomMessageEditor({ messages, onAdd, onRemove }: CustomMessageEditorProps) {
  const [newMessage, setNewMessage] = useState('');
  const [isExpanded, setIsExpanded] = useState(false);

  const handleAdd = () => {
    if (newMessage.trim()) {
      onAdd(newMessage.trim());
      setNewMessage('');
    }
  };

  return (
    <div className="space-y-3">
      <button
        onClick={() => setIsExpanded(!isExpanded)}
        className="flex items-center justify-between w-full text-left"
      >
        <span className="type-label text-slate-300">
          Custom TTS Messages ({messages.length})
        </span>
        {isExpanded ? <IconChevronUp size={18} /> : <IconChevronDown size={18} />}
      </button>
      
      {isExpanded && (
        <div className="space-y-2 pt-2">
          {/* Preset examples */}
          <div className="type-word text-slate-500 mb-2">
            Preset examples: {PRESET_MESSAGES.authoritative.slice(0, 2).join(' | ')}
          </div>
          
          {/* Custom messages list */}
          {messages.map((msg, index) => (
            <div
              key={index}
              className="flex items-center gap-2 p-2 bg-slate-800 rounded type-word"
            >
              <span className="flex-1 text-slate-300 truncate">{msg}</span>
              <button
                onClick={() => onRemove(index)}
                className="p-1 text-red-400 hover:text-red-300"
              >
                <IconTrash size={16} />
              </button>
            </div>
          ))}
          
          {/* Add new message */}
          <div className="flex gap-2">
            <input
              type="text"
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleAdd()}
              placeholder="Add custom warning message…"
              className="flex-1 px-3 py-2 bg-slate-800 border border-slate-700 rounded type-body text-white placeholder-slate-500 focus:outline-none focus:ring-2 focus:ring-emerald-500"
            />
            <button
              onClick={handleAdd}
              disabled={!newMessage.trim()}
              className="p-2 bg-emerald-600 text-white rounded hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <IconPlus size={18} />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// =============================================================================
// Main Component
// =============================================================================

interface SecurityPanelProps {
  className?: string;
  onTrigger?: () => void;
  /** Set while watching cannot start (for example, no person model yet). */
  armBlockedReason?: string;
  /** Runs the start press through the page's question before a second watch. */
  guardArm?: (arm: () => void, opener: HTMLElement) => void;
}

export function SecurityPanel({ className = '', onTrigger, armBlockedReason, guardArm }: SecurityPanelProps) {
  const {
    armingState,
    settings,
    currentPersonCount,
    armingTimeRemaining,
    arm,
    disarm,
    armNow,
    updateSettings,
    setArmingTimeRemaining,
    setArmingState,
    setAllowedPersons,
    setAlertMode,
    updateAlertSettings,
    addCustomMessage,
    removeCustomMessage,
  } = useSecurityStore();

  const countdownRef = useRef<NodeJS.Timeout | null>(null);

  // Handle arming countdown
  useEffect(() => {
    if (armingState === 'arming' && armingTimeRemaining > 0) {
      countdownRef.current = setInterval(() => {
        const newTime = armingTimeRemaining - 1;
        setArmingTimeRemaining(newTime);
        
        if (newTime <= 0) {
          setArmingState('armed');
          if (countdownRef.current) {
            clearInterval(countdownRef.current);
          }
        }
      }, 1000);

      return () => {
        if (countdownRef.current) {
          clearInterval(countdownRef.current);
        }
      };
    }
  }, [armingState, armingTimeRemaining, setArmingTimeRemaining, setArmingState]);

  // Initialize TTS
  useEffect(() => {
    if (settings.alerts.tts.enabled) {
      const tts = getTTSManager();
      tts.initialize().catch(console.error);
      tts.setCustomMessages(settings.customMessages);
    }
  }, [settings.alerts.tts.enabled, settings.customMessages]);

  // Handle triggered state
  useEffect(() => {
    if (armingState === 'triggered') {
      onTrigger?.();
    }
  }, [armingState, onTrigger]);

  const isArmedOrArming = armingState === 'armed' || armingState === 'arming' || armingState === 'triggered';

  return (
    <div className={`bg-slate-900 border border-slate-700 rounded-xl p-6 space-y-6 ${className}`}>
      {/* Header */}
      <div className="flex items-center justify-between">
        <h2 className="type-entry text-white flex items-center gap-2">
          <IconShield size={24} className="text-emerald-400" />
          Security Mode
        </h2>
        <div className={`px-3 py-1 rounded-full type-label ${
          armingState === 'triggered'
            ? 'bg-red-500/20 text-red-400 animate-pulse'
            : armingState === 'armed'
            ? 'bg-emerald-500/20 text-emerald-400'
            : armingState === 'arming'
            ? 'bg-yellow-500/20 text-yellow-400'
            : 'bg-slate-700 text-slate-400'
        }`}>
          {getArmingStateLabel(armingState)}
        </div>
      </div>

      {/* Status Indicator */}
      <StatusIndicator
        armingState={armingState}
        currentPersonCount={currentPersonCount}
        allowedPersons={settings.allowedPersons}
      />

      {/* Arm/Disarm Button */}
      <ArmButton
        armingState={armingState}
        armingTimeRemaining={armingTimeRemaining}
        onArm={(opener) => (guardArm ? guardArm(arm, opener) : arm())}
        onDisarm={disarm}
        onArmNow={armNow}
        armBlockedReason={armBlockedReason}
      />

      {/* Settings (fixed while watching or during the wait) */}
      <div className={`space-y-6 transition-opacity ${isArmedOrArming ? 'opacity-50' : ''}`}>
        {/* The wait before watching starts */}
        <StartWaitChoice
          value={settings.armingCountdown}
          onChange={(seconds) => updateSettings({ armingCountdown: seconds })}
          disabled={isArmedOrArming}
        />

        {/* Person Count */}
        <PersonCountSlider
          value={settings.allowedPersons}
          onChange={setAllowedPersons}
          disabled={isArmedOrArming}
        />

        {/* Alert Mode */}
        <AlertModeToggle
          value={settings.alertMode}
          onChange={setAlertMode}
          disabled={isArmedOrArming}
        />

        {/* Alert Settings */}
        {settings.alertMode === 'extreme' && (
          <div className="space-y-4 p-4 bg-slate-800/30 rounded-lg">
            <h3 className="type-group text-slate-300 flex items-center gap-2">
              <IconSettings size={16} />
              Alert Settings
            </h3>
            
            {/* Siren */}
            <label className="flex items-center justify-between">
              <span className="type-word text-slate-400">Siren Sound</span>
              <button
                onClick={() => updateAlertSettings({ 
                  sirenEnabled: !settings.alerts.sirenEnabled 
                })}
                disabled={isArmedOrArming}
                className={`p-2 rounded-lg transition-colors ${
                  settings.alerts.sirenEnabled
                    ? 'bg-red-500/20 text-red-400'
                    : 'bg-slate-700 text-slate-500'
                }`}
              >
                {settings.alerts.sirenEnabled ? (
                  <IconVolume2 size={18} />
                ) : (
                  <IconVolumeX size={18} />
                )}
              </button>
            </label>

            {/* TTS */}
            <label className="flex items-center justify-between">
              <span className="type-word text-slate-400">Voice Warnings</span>
              <button
                onClick={() => updateAlertSettings({ 
                  tts: { ...settings.alerts.tts, enabled: !settings.alerts.tts.enabled } 
                })}
                disabled={isArmedOrArming}
                className={`p-2 rounded-lg transition-colors ${
                  settings.alerts.tts.enabled
                    ? 'bg-emerald-500/20 text-emerald-400'
                    : 'bg-slate-700 text-slate-500'
                }`}
              >
                {settings.alerts.tts.enabled ? (
                  <IconBell size={18} />
                ) : (
                  <IconBellOff size={18} />
                )}
              </button>
            </label>

            {/* Flash */}
            <label className="flex items-center justify-between">
              <span className="type-word text-slate-400">Screen Flash</span>
              <button
                onClick={() => updateAlertSettings({
                  flashEnabled: !settings.alerts.flashEnabled
                })}
                disabled={isArmedOrArming}
                aria-label={settings.alerts.flashEnabled ? 'Disable screen flash' : 'Enable screen flash'}
                aria-pressed={settings.alerts.flashEnabled}
                className={`p-2 rounded-lg transition-colors ${
                  settings.alerts.flashEnabled
                    ? 'bg-yellow-500/20 text-yellow-400'
                    : 'bg-slate-700 text-slate-500'
                }`}
              >
                {settings.alerts.flashEnabled ? (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2" />
                  </svg>
                ) : (
                  <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                    <circle cx="12" cy="12" r="8" />
                  </svg>
                )}
              </button>
            </label>

            {/* Volume Slider */}
            {settings.alerts.sirenEnabled && (
              <div className="space-y-2">
                <div className="flex items-center justify-between type-word">
                  <span className="text-slate-400">Siren Volume</span>
                  <span className="text-slate-300">{settings.alerts.sirenVolume}%</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={settings.alerts.sirenVolume}
                  onChange={(e) => updateAlertSettings({ 
                    sirenVolume: parseInt(e.target.value) 
                  })}
                  disabled={isArmedOrArming}
                  className="w-full h-1 bg-slate-700 rounded-lg appearance-none cursor-pointer accent-red-500"
                />
              </div>
            )}

            {/* Custom Messages */}
            {settings.alerts.tts.enabled && (
              <CustomMessageEditor
                messages={settings.customMessages}
                onAdd={addCustomMessage}
                onRemove={removeCustomMessage}
              />
            )}
          </div>
        )}

        {/* Silent mode info */}
        {settings.alertMode === 'silent' && (
          <div className="p-4 bg-blue-500/10 border border-blue-500/30 rounded-lg">
            <p className="type-body text-blue-300">
              <strong>Silent Mode:</strong> No siren, voice, flash or notification. Each alert is saved with its time,
              and with a picture while Keep alert pictures is on. The History key shows the alerts.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

export default SecurityPanel;

