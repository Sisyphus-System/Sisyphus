use std::path::PathBuf;
use std::process::Command;

fn main() {
    // ".exe" on Windows, empty on Linux.
    let name = format!("Sisyphus{}", std::env::consts::EXE_SUFFIX);
    let executable = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|directory| directory.join(&name)))
        .unwrap_or_else(|| PathBuf::from(&name));

    if let Err(error) = Command::new(&executable).spawn() {
        eprintln!("Impossible de lancer Sisyphus ({executable:?}): {error}");
        std::process::exit(1);
    }
}
