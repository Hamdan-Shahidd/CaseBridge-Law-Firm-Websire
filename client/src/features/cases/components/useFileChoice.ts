import { useState } from 'react';
import { checkFile, type FileProblem } from '../files';

/** The chosen file and what is wrong with it, checked as it is chosen and again on sending. */
export function useFileChoice() {
  const [file, setFile] = useState<File | null>(null);
  const [problem, setProblem] = useState<FileProblem | null>(null);

  return {
    problem,
    choose: (next: File | null) => {
      setFile(next);
      setProblem(next ? checkFile(next) : null);
    },
    /** The file if it may be sent; otherwise null, with the problem shown. */
    take: (): File | null => {
      const found = checkFile(file);
      setProblem(found);
      return found ? null : file;
    },
  };
}
