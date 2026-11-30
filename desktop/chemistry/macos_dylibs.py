"""Match loaded Mach-O images to the actual files in the installed science prefix."""
import ctypes
import os
from pathlib import Path


def loaded_images():
    dyld = ctypes.CDLL(None)
    dyld._dyld_image_count.restype = ctypes.c_uint32
    dyld._dyld_get_image_name.argtypes = [ctypes.c_uint32]
    dyld._dyld_get_image_name.restype = ctypes.c_char_p
    return {Path(os.fsdecode(name)).resolve() for index in range(dyld._dyld_image_count())
            if (name := dyld._dyld_get_image_name(index))}


def verified_loaded_modules(root, members):
    loaded = loaded_images()
    modules = {}
    for name in ('libxtb.6.dylib', 'libopenblas.0.dylib', 'libomp.dylib'):
        relative = 'lib/' + name
        expected = (root / relative).resolve()
        if relative not in members or expected not in loaded:
            raise RuntimeError('Unexpected loaded library: ' + name)
        modules[name] = str(expected)
    return modules
