use std::path::PathBuf;
use std::process::Command;

fn main() {
    let executable = std::env::current_exe()
        .ok()
        .and_then(|path| path.parent().map(|directory| directory.join("Sisyphus.exe")))
        .unwrap_or_else(|| PathBuf::from("Sisyphus.exe"));

    if let Err(error) = Command::new(&executable).spawn()
    {
        eprintln!("Impossible de lancer Sisyphus ({executable:?}): {error}");
        std::process::exit(1);
    }
}
