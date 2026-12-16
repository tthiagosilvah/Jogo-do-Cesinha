<?php
// Ponte entre o jogo e o celular usado como controle (mesmas regras do PadRelay em kd_server.py).
// Guarda cada sala num arquivo temporário do servidor; salas paradas há 15 minutos são apagadas. Precisa de PHP 7.1 ou mais novo.
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
error_reporting(0);
$DIR = sys_get_temp_dir() . '/kd-pad-' . substr(md5(__DIR__), 0, 10);
$ABC = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

function out($o, $code = 200) {
  http_response_code($code);
  echo json_encode($o);
  exit;
}
if (!is_dir($DIR) && !@mkdir($DIR, 0700, true) && !is_dir($DIR)) out(array('ok' => false, 'err' => 'sem pasta temporaria'), 500);

function code($n, $abc) {
  $s = '';
  for ($i = 0; $i < $n; $i++) $s .= $abc[random_int(0, strlen($abc) - 1)];
  return $s;
}
// abre a sala com trava, aplica $fn (por referência) e grava se $fn devolver true
function room($file, $fn) {
  $h = @fopen($file, 'r+');
  if (!$h) out(array('ok' => false, 'err' => 'sala'), 404);
  flock($h, LOCK_EX);
  $r = json_decode(stream_get_contents($h), true);
  if (!is_array($r)) { flock($h, LOCK_UN); fclose($h); out(array('ok' => false, 'err' => 'sala'), 404); }
  if ($fn($r)) { rewind($h); ftruncate($h, 0); fwrite($h, json_encode($r)); fflush($h); }
  flock($h, LOCK_UN);
  fclose($h);
  return $r;
}
function push(&$r, $to, $m) {
  $r['n'][$to]++;
  $r['q'][$to][] = array($r['n'][$to], $m);
  if (count($r['q'][$to]) > 60) $r['q'][$to] = array_slice($r['q'][$to], -60);
}
function side($r, $key) {
  if ($key === '') return '';
  if (hash_equals($r['h'], $key)) return 'h';
  return $r['p'] !== '' && hash_equals($r['p'], $key) ? 'p' : '';
}

$op = isset($_GET['op']) ? $_GET['op'] : '';
if ($op === 'new') {
  $all = glob($DIR . '/*.json');
  foreach ($all ? $all : array() as $f) if (@filemtime($f) < time() - 900) @unlink($f);
  $all = glob($DIR . '/*.json');
  if ($all && count($all) > 200) out(array('ok' => false, 'err' => 'muitas salas'), 503);
  do { $id = code(6, $ABC); $file = "$DIR/$id.json"; } while (file_exists($file));
  $key = code(20, $ABC);
  $new = array('h' => $key, 'p' => '', 'n' => array('h' => 0, 'p' => 0), 'q' => array('h' => array(), 'p' => array()));
  if (file_put_contents($file, json_encode($new), LOCK_EX) === false) out(array('ok' => false, 'err' => 'sem escrita'), 500);
  out(array('ok' => true, 'room' => $id, 'key' => $key));
}

$id = isset($_GET['room']) ? strtoupper((string) $_GET['room']) : '';
if (!preg_match('/^[A-Z0-9]{6}$/', $id)) out(array('ok' => false, 'err' => 'sala'), 404);
$file = "$DIR/$id.json";
if ($op === 'join') {
  $key = code(20, $ABC);
  $r = room($file, function (&$r) use ($key) {
    $r['p'] = $key;
    $r['q']['p'] = array();
    push($r, 'h', array('t' => 'join'));
    return true;
  });
  out(array('ok' => true, 'key' => $key, 'seq' => $r['n']['p']));
}

$key = isset($_GET['key']) ? (string) $_GET['key'] : '';
if ($op === 'send') {
  $raw = file_get_contents('php://input');
  $msgs = strlen($raw) > 32768 ? null : json_decode($raw, true);
  if (!is_array($msgs) || count($msgs) > 20) out(array('ok' => false, 'err' => 'mensagem'), 400);
  $who = '';
  room($file, function (&$r) use ($key, $msgs, &$who) {
    $who = side($r, $key);
    if ($who === '') return false;
    foreach ($msgs as $m) push($r, $who === 'h' ? 'p' : 'h', $m);
    return true;
  });
  if ($who === '') out(array('ok' => false, 'err' => 'sala'), 403);
  out(array('ok' => true));
}
if ($op === 'poll') {
  $since = isset($_GET['since']) ? (int) $_GET['since'] : 0;
  $end = microtime(true) + 12;
  while (true) {
    $r = room($file, function (&$r) { return false; });
    $who = side($r, $key);
    if ($who === '') out(array('ok' => false, 'err' => 'sala'), 403);
    $seq = $r['n'][$who];
    if ($since < 0) $since = $seq;
    $msgs = array();
    foreach ($r['q'][$who] as $e) if ($e[0] > $since) $msgs[] = $e[1];
    if ($msgs || microtime(true) > $end) {
      clearstatcache(true, $file);
      if (time() - @filemtime($file) > 60) @touch($file); // sala em uso não expira
      out(array('ok' => true, 'seq' => $seq, 'msgs' => $msgs));
    }
    usleep(35000);
  }
}
out(array('ok' => false, 'err' => 'operacao'), 400);
