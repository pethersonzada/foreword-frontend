"""Deterministic test-only provider transport for the canonical backend."""
import json
import httpx
from test_production import outline
from production import EpisodeDirection

LINES=[
"Joana chegou ao farol quando a chuva apagou as luzes da cidade.",
"No rádio, uma voz repetia um pedido de ajuda entre longos intervalos.",
"Ela abriu a porta do painel e encontrou um fusível solto.",
"O vento empurrava a janela enquanto o sinal ficava cada vez mais fraco.",
"Joana encaixou o fusível e escutou o motor começar a girar.",
"No horizonte, o barco respondeu com três lampejos. A estação estava segura."
]
def transport(req):
    assert req.url.host=="api.groq.com"
    assert req.headers["Authorization"]=="Bearer fixture-key-not-real"
    body=json.loads(req.content);raw=json.loads(body["messages"][1]["content"])
    if raw.get("operation")=="outline":
        data=outline();data["episodes"][0]["script"]=" ".join(LINES)
        data["episodes"][0]["title"]=data["title"]
        data["genre"]=raw["genre"];data["narratorVoice"]=raw["narrator"]
    elif "lines" in raw:
        # Same approved test narration. The provider only supplies direction;
        # the canonical server assembles the exact speech and cast.
        schema=body["response_format"]
        assert schema["type"]=="json_schema" and schema["json_schema"]["strict"]
        indices=[line["index"] for line in raw["lines"]]
        assert 2<=len(indices)<=10 and indices==list(range(len(indices)))
        split=(len(indices)+1)//2
        def shot(index,second):
            return {"intent":"Joana observa a estação","lineIndex":index,
                    "light":"signal" if second else "work","speakerIndex":0,
                    "actors":[{"index":0,"pose":"listen","mood":"worry","at":[0,0,1]}],
                    "camera":"medium" if second else "close","delivery":"suspense"}
        data={"scenes":[
            {"label":"Chegada ao farol","stage":"relay-yard","shots":[shot(i,False) for i in indices[:split]]},
            {"label":"Restabelecer o sinal","stage":"relay-control","shots":[shot(i,True) for i in indices[split:]]}
        ]}
        EpisodeDirection.model_validate(data)
    else:raise AssertionError("Unexpected provider operation")
    return httpx.Response(200,json={"model":body["model"],"choices":[{"finish_reason":"stop","message":{"content":json.dumps(data)}}],"usage":{"cost":0,"prompt_tokens":100,"completion_tokens":100}})
