<?php
declare(strict_types=1);

// Local PHP -S router for the deployed /qsyn/ subpath.
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
// Serve only exact flat assets and generated content-hashed JS modules.
if (preg_match('~\A/qsyn/assets/([A-Za-z0-9_-]+\.(?:js|css)|chart-chunks/chunk-[A-Z0-9]+\.js)\z~D', $path, $match)) {
    $asset = __DIR__ . '/public/assets/' . $match[1];
    if (is_file($asset) && !is_link($asset)) {
        header('Content-Type: ' . (str_ends_with($asset, '.css') ? 'text/css' : 'application/javascript') . '; charset=utf-8');
        readfile($asset);
        return true;
    }
}
require __DIR__ . '/public/index.php';
