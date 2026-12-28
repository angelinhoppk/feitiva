<?php
/* Avisa por e-mail quando chega um pedido pelo formulário do site.
   O registro do pedido fica no Supabase; aqui só sai o aviso.
   Quem recebe: o endereço escrito em email-dos-pedidos.txt, uma pasta acima de
   public_html, fora do alcance de quem visita o site. Sem o arquivo, nada é enviado. */
declare(strict_types=1);

const DE = 'site@feitiva.com.br';
const POR_HORA = 40; // trava contra enxurrada de avisos

header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');

function sair(int $codigo): void
{
    http_response_code($codigo);
    echo json_encode(['ok' => $codigo === 200]);
    exit;
}

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') {
    header('Allow: POST');
    sair(405);
}
// só aceita envio feito pelas páginas do próprio site
$origem = parse_url($_SERVER['HTTP_ORIGIN'] ?? '', PHP_URL_HOST);
if (!in_array($origem, ['feitiva.com.br', 'www.feitiva.com.br'], true)) {
    sair(403);
}

$arquivo = getenv('FEITIVA_ARQUIVO_AVISO') ?: dirname(__DIR__, 2) . '/email-dos-pedidos.txt';
$para = is_readable($arquivo) ? filter_var(trim((string) file_get_contents($arquivo)), FILTER_VALIDATE_EMAIL) : false;
if (!$para) {
    sair(503);
}

$dados = json_decode((string) file_get_contents('php://input', false, null, 0, 16384), true);
if (!is_array($dados)) {
    sair(400);
}
$campo = function (string $nome, int $max, bool $linhas = false, ?array $de = null) use ($dados): string {
    $de ??= $dados;
    $v = is_string($de[$nome] ?? null) ? str_replace("\r\n", "\n", $de[$nome]) : '';
    // tira caracteres de controle; quebra de linha só é aceita na mensagem
    $v = $linhas ? preg_replace('/[^\P{C}\n]/u', '', $v) : preg_replace('/\p{C}/u', ' ', $v);
    return trim(mb_substr($v ?? '', 0, $max));
};
$nome = $campo('name', 120);
$fone = $campo('phone', 20);
$email = filter_var($campo('email', 160), FILTER_VALIDATE_EMAIL) ?: '';
$texto = $campo('message', 2000, true);
$indicou = $campo('indicacao', 120, false, is_array($dados['origin'] ?? null) ? $dados['origin'] : []);
$num = preg_replace('/\D/', '', $fone);
$temFone = in_array(strlen($num), [10, 11], true);
if (mb_strlen($nome) < 2 || ($email === '' && !$temFone)) {
    sair(400);
}

// contador por hora, sem guardar nada sobre quem enviou
$trava = fopen(sys_get_temp_dir() . '/feitiva-pedidos.json', 'c+');
if ($trava && flock($trava, LOCK_EX)) {
    $c = json_decode((string) stream_get_contents($trava), true);
    $hora = date('YmdH');
    $n = is_array($c) && ($c['hora'] ?? '') === $hora ? (int) $c['n'] : 0;
    if ($n >= POR_HORA) {
        sair(429);
    }
    ftruncate($trava, 0);
    rewind($trava);
    fwrite($trava, json_encode(['hora' => $hora, 'n' => $n + 1]));
    fclose($trava);
}

$corpo = "Chegou um pedido pelo site da Feitiva.\n\nNome: $nome\n"
    . ($fone !== '' ? "WhatsApp: $fone\n" : '')
    . ($temFone ? "Responder no WhatsApp: https://wa.me/55$num\n" : '')
    . ($email !== '' ? "E-mail: $email\n" : '')
    . ($indicou !== '' ? "Quem indicou: $indicou\n" : '')
    . ($texto !== '' ? "\nO que a pessoa escreveu:\n$texto\n" : '');
$cab = [
    'From' => 'Site da Feitiva <' . DE . '>',
    'MIME-Version' => '1.0',
    'Content-Type' => 'text/plain; charset=UTF-8',
    'Content-Transfer-Encoding' => 'base64',
];
if ($email !== '') {
    $cab['Reply-To'] = $email;
}
$assunto = mb_encode_mimeheader("Pedido novo pelo site: $nome", 'UTF-8', 'B');
sair(mail($para, $assunto, chunk_split(base64_encode($corpo)), $cab, '-f' . DE) ? 200 : 502);
