import type { AnswerData } from '@chaizi/core';

type Props = {
  answers: AnswerData[];
  found: Set<number>;
  hinted: Set<number>;
};

export default function Tiles({ answers, found, hinted }: Props) {
  return (
    <div className={`answers${answers.length > 27 ? ' cols-10' : ''}`}>
      {answers.map((ans, i) => {
        const isFound = found.has(i);
        const showPy = isFound || hinted.has(i);
        return (
          <div key={i} className={`tile${isFound ? ' found' : ''}${showPy ? ' py-on' : ''}`}>
            <div className="py">{ans.p}</div>
            <div className="box">{isFound ? ans.c : ''}</div>
          </div>
        );
      })}
    </div>
  );
}
