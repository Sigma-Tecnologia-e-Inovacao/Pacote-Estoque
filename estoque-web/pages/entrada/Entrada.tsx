import { LancamentoForm } from '../../components/LancamentoForm';
import { useSessao } from '../../auth/session';
import { ImportarNfeDropzone } from './ImportarNfeDropzone';

/**
 * Entrada screen: registers material arriving for an item, one by one, or reads the XML of a NF-e
 * (the card above the form) to bring the items of a whole nota in.
 */
export function Entrada() {
  const { podeEditar } = useSessao();
  return (
    <LancamentoForm
      tipo="ENTRADA"
      acima={podeEditar ? <ImportarNfeDropzone /> : undefined}
    />
  );
}
