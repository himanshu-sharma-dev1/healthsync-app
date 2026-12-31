import { useState } from 'react';
import { Copy, Pencil, RotateCw, WalletCards } from 'lucide-react';
import { useClinic } from '../api';

type Props = {
  text: string;
  topic: string;
  busy: boolean;
  hi: boolean;
  edit?: () => void;
  repeat?: () => void;
};

export function AnswerTools({ text, topic, busy, hi, edit, repeat }: Props) {
  const { go, me } = useClinic();
  const [feedback, setFeedback] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setFeedback(hi ? 'कॉपी हुआ' : 'Copied');
    } catch {
      setFeedback(hi ? 'टेक्स्ट चुनकर कॉपी करें' : 'Select the answer to copy manually');
    }
  }
  return (
    <div className="answer-tools">
      {topic === 'billing' && me.role === 'patient' && (
        <button onClick={() => go('billing')}>
          <WalletCards />
          {hi ? 'भुगतान' : 'Payments & receipts'}
        </button>
      )}
      <button onClick={copy}>
        <Copy />
        {feedback || (hi ? 'कॉपी' : 'Copy')}
      </button>
      {edit && (
        <button disabled={busy} onClick={edit}>
          <Pencil />
          {hi ? 'सवाल बदलें' : 'Edit question'}
        </button>
      )}
      {repeat && (
        <button disabled={busy} onClick={repeat}>
          <RotateCw />
          {hi ? 'फिर से जाँचें' : 'Check again'}
        </button>
      )}
    </div>
  );
}
