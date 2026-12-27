import { KeyboardEvent, useEffect, useState } from 'react';
import { IoClose, IoEye, IoEyeOffOutline } from 'react-icons/io5';

import IconButton from '../../../common/components/buttons/IconButton';
import Input from '../../../common/components/input/input/Input';
import { normaliseInput } from '../../../common/components/url-feed-overlay/UrlFeedOverlay';
import {
  setMessage,
  useExternalMessageInput as useSecondaryMessageInput,
  useTimerMessageInput,
} from '../../../common/hooks/useSocket';
import { useTimerFeed } from '../../../common/hooks/useTimerFeed';
import InputRow from './InputRow';
import TimerControlsPreview from './TimerViewControl';

import style from './InputRow.module.scss';

export default function MessageControl() {
  return (
    <>
      <TimerControlsPreview />
      <TimerMessageInput />
      <SecondaryInput />
      <FeedUrlInput />
    </>
  );
}

function TimerMessageInput() {
  const { text, visible } = useTimerMessageInput();

  return (
    <InputRow
      label='Timer Message'
      placeholder='Message shown fullscreen in stage timer'
      text={text}
      visible={visible}
      changeHandler={(newValue) => setMessage.timerText(newValue)}
    >
      <IconButton
        aria-label='Toggle timer message visibility'
        onClick={() => setMessage.timerVisible(!visible)}
        variant={visible ? 'primary' : 'subtle'}
      >
        {visible ? <IoEye /> : <IoEyeOffOutline />}
      </IconButton>
    </InputRow>
  );
}

function SecondaryInput() {
  const { text, visible } = useSecondaryMessageInput();

  const toggleSecondary = () => {
    if (visible) {
      setMessage.timerSecondarySource(null);
    } else {
      setMessage.timerSecondarySource('secondary');
    }
  };

  return (
    <InputRow
      label='Secondary Message'
      placeholder='Message shown as secondary text in stage timer'
      text={text}
      visible={visible}
      changeHandler={(newValue) => setMessage.secondaryMessage(newValue)}
    >
      <IconButton
        aria-label='Toggle secondary message visibility'
        onClick={toggleSecondary}
        variant={visible ? 'primary' : 'subtle'}
      >
        {visible ? <IoEye /> : <IoEyeOffOutline />}
      </IconButton>
    </InputRow>
  );
}

/**
 * A plain, always-visible counterpart to PlaybackControl's click-to-reveal Feed preview
 * trigger - same saved feed address (see useTimerFeed), so it is also what shows on every
 * connected Timer view, not just this panel. Saving an address turns sharing on; clearing
 * removes the address. Surfaced as an ordinary labeled field here since that is where an
 * operator scanning this panel for "where do I put a URL" naturally looks, next to the other
 * two message fields. Commits on blur or Enter rather than on every keystroke, so a URL
 * being typed is not reparsed (and rejected) one character at a time.
 */
function FeedUrlInput() {
  const { savedUrl, enabled, onSavedUrlChange } = useTimerFeed();
  const [draft, setDraft] = useState(savedUrl ?? '');

  // keep the draft in sync when the saved address changes elsewhere (eg the Feed preview trigger)
  useEffect(() => {
    setDraft(savedUrl ?? '');
  }, [savedUrl]);

  const commit = () => {
    const trimmed = draft.trim();
    if (!trimmed) {
      if (savedUrl !== null) {
        onSavedUrlChange(null);
      }
      return;
    }
    const normalised = normaliseInput(trimmed);
    if (normalised) {
      // committing the saved address again also turns a stopped feed back on
      if (normalised !== savedUrl || !enabled) {
        onSavedUrlChange(normalised);
      }
      setDraft(normalised);
    }
    // an unparseable value is left in the field uncommitted rather than silently reverted,
    // so the operator can see and fix what they typed
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      event.currentTarget.blur();
    }
  };

  const handleClear = () => {
    onSavedUrlChange(null);
    setDraft('');
  };

  return (
    <div>
      <label className={style.label} htmlFor='feed-url'>
        Feed URL
      </label>
      <div className={style.inputItems}>
        <Input
          id='feed-url'
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
          placeholder='Paste a URL to show in Feed preview (FreeShow, ProPresenter output, YouTube...)'
        />
        {savedUrl && (
          <IconButton aria-label='Clear feed URL' onClick={handleClear} variant='subtle-destructive'>
            <IoClose />
          </IconButton>
        )}
      </div>
    </div>
  );
}
