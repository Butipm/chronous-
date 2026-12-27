import { SupportedEntry } from 'ontime-types';
import { IoAdd } from 'react-icons/io5';

import { useTranslation } from '../../../translation/TranslationProvider';
import Button from '../buttons/Button';
import EmptyFill from './EmptyFill';

import style from './EmptyRundown.module.scss';

interface EmptyRundownProps {
  handleAddNew?: (type: SupportedEntry) => void;
  onAddMultiple?: () => void;
  className?: string;
}

export default function EmptyRundown({ handleAddNew, onAddMultiple, className }: EmptyRundownProps) {
  const { getLocalizedString } = useTranslation();
  return (
    <EmptyFill text={getLocalizedString('common.no_data')} className={className}>
      {(handleAddNew || onAddMultiple) && (
        <div className={style.inline}>
          {handleAddNew && (
            <>
              <Button onClick={() => handleAddNew(SupportedEntry.Event)} variant='primary' size='large'>
                <IoAdd />
                Create Event
              </Button>
              <Button onClick={() => handleAddNew(SupportedEntry.Group)} variant='primary' size='large'>
                <IoAdd />
                Create Group
              </Button>
            </>
          )}
          {onAddMultiple && (
            <Button onClick={onAddMultiple} variant='primary' size='large' title='Add several events at once'>
              <IoAdd />
              Add multiple
            </Button>
          )}
        </div>
      )}
    </EmptyFill>
  );
}
