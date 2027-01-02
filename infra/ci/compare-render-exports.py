"""Compare decoded video and AAC packets from two fixed 939-frame Cinema runs."""
import argparse
import hashlib
import json
import subprocess

def command(*args):
    return subprocess.run(args, check=True, stdout=subprocess.PIPE).stdout

def inspect(filename):
    probe=json.loads(command("ffprobe","-v","error","-count_frames","-show_streams","-show_format","-of","json",filename))
    assert len(probe["streams"])==2,"Expected video and audio only"
    video=next(s for s in probe["streams"] if s["codec_type"]=="video")
    audio=next(s for s in probe["streams"] if s["codec_type"]=="audio")
    assert (video["codec_name"],video["width"],video["height"],video["avg_frame_rate"],int(video["nb_read_frames"]))==("h264",720,1280,"30/1",939)
    assert video["r_frame_rate"]=="30/1"
    assert audio["codec_name"]=="aac" and audio["sample_rate"]=="48000"
    assert abs(float(video["duration"])-31.3)<0.001
    assert abs(float(audio["duration"])-31.3)<0.05
    assert abs(float(probe["format"]["duration"])-31.3)<0.05
    # SHA-256 per decoded frame, including its timestamp, in display order.
    frames=command("ffmpeg","-v","error","-xerror","-i",filename,"-map","0:v:0","-f","framehash","-hash","sha256","-")
    rows=[line for line in frames.splitlines() if line and not line.startswith(b"#")]
    assert len(rows)==939,"Decoded frame count changed"
    aac=command("ffmpeg","-v","error","-xerror","-i",filename,"-map","0:a:0","-c","copy","-f","hash","-hash","sha256","-").decode().strip()
    return {"frames":len(rows),"video_frames_sha256":hashlib.sha256(b"\n".join(rows)).hexdigest(),"aac_packets_sha256":aac,"video_seconds":float(video["duration"]),"audio_seconds":float(audio["duration"])}

def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument("reference")
    parser.add_argument("candidate")
    args=parser.parse_args()
    reference,candidate=inspect(args.reference),inspect(args.candidate)
    print(json.dumps({"reference":reference,"candidate":candidate},indent=2))
    assert reference==candidate,"Decoded frame pixels, timing or AAC packets changed"
    print("Cinema 939-frame equivalence: PASS")

if __name__=="__main__": main()
