import { memo } from 'react';

import CopyTag from '../../../../common/components/copy-tag/CopyTag';

import style from './EventEditorFooter.module.scss';

interface EventEditorFooterProps {
  id: string;
  cue: string;
}

export default memo(EventEditorFooter);
function EventEditorFooter({ id, cue }: EventEditorFooterProps) {
  const loadById = `/chronous/load/id "${id}"`;
  const loadByCue = `/chronous/load/cue "${cue}"`;

  return (
    <div className={style.footer}>
      <CopyTag copyValue={loadById}>{loadById}</CopyTag>
      <CopyTag copyValue={loadByCue}>{loadByCue}</CopyTag>
    </div>
  );
}
