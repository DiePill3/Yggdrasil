// Nur für Prüfskripte (node --import): Windows kann einem Prozess kein SIGTERM schicken, kill() beendet ihn dort sofort.
// Dieses Ersatzstück löst das Signal aus, wenn der Elternprozess es als Nachricht schickt.
process.on('message', (signal) => process.emit(signal, signal));
