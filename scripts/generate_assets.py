"""Compatibilidade com o comando antigo de geração dos recursos.

O script de shell usa ImageMagick e preserva a marca escolhida no C44.
"""
from pathlib import Path
import subprocess


if __name__ == "__main__":
    script = Path(__file__).with_name("generate_assets.sh")
    subprocess.run(["bash", str(script)], check=True)
