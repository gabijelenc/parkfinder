"""Build only the sealed public assets for the separate academic Worker. No deploy."""
from pathlib import Path
import importlib.util,json
HERE=Path(__file__).resolve().parent
ROOT=HERE.parents[2]
spec=importlib.util.spec_from_file_location('pf_hosted_builder',ROOT/'release/controlled/frontend/build.py')
builder=importlib.util.module_from_spec(spec);spec.loader.exec_module(builder)
meta=builder.build(HERE/'public',json.loads((HERE.parent/'runtime.hosted.json').read_text()),frontend_origin='https://icy-truth-4a11.gjelenc.workers.dev')
print('PUBLIC_BUILD_READY',meta['build_id'],'origin='+meta['frontend_origin'],'NO_DEPLOY_EXECUTED')
