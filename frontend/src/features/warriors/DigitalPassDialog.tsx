import { useEffect, useRef, useState } from 'react'
import html2canvas from 'html2canvas'
import QRCode from 'qrcode'
import { format, parseISO } from 'date-fns'
import { Download, Share2 } from 'lucide-react'
import { toast } from 'sonner'
import { SpartanMark } from '@/components/brand/WarriorLogo'
import { MemberAvatar } from '@/components/shared/MemberAvatar'
import { StatusBadge } from '@/components/shared/StatusBadge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { calculateMembershipStatus } from '@/lib/domain/calculations'
import type { MemberRow } from '@/types/database'

interface DigitalPassDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  member: MemberRow
  planName: string
  gymName?: string
}

export function DigitalPassDialog({
  open,
  onOpenChange,
  member,
  planName,
  gymName = 'WARRIOR FIT',
}: DigitalPassDialogProps) {
  const passRef = useRef<HTMLDivElement>(null)
  const [qrDataUrl, setQrDataUrl] = useState<string>('')
  const [isExporting, setIsExporting] = useState(false)

  const statusSummary = calculateMembershipStatus(member)

  useEffect(() => {
    if (!open) return
    const payload = JSON.stringify({
      app: 'WARRIOR_FIT',
      id: member.id,
      code: member.member_code,
      name: member.full_name,
    })
    void QRCode.toDataURL(payload, {
      width: 220,
      margin: 1,
      color: { dark: '#09090B', light: '#FFFFFF' },
    })
      .then(setQrDataUrl)
      .catch(() => setQrDataUrl(''))
  }, [open, member.id, member.member_code, member.full_name])

  const renderPassCanvas = async () => {
    if (!passRef.current) throw new Error('Pass element unavailable')
    return html2canvas(passRef.current, {
      scale: 2,
      backgroundColor: '#09090B',
      useCORS: true,
    })
  }

  const handleDownload = async () => {
    setIsExporting(true)
    try {
      const canvas = await renderPassCanvas()
      const url = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = url
      a.download = `${member.member_code}-pass.png`
      a.click()
      toast.success('Digital pass downloaded')
    } catch {
      toast.error('Failed to export pass image')
    } finally {
      setIsExporting(false)
    }
  }

  const handleShare = async () => {
    setIsExporting(true)
    try {
      const canvas = await renderPassCanvas()
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'))
      if (!blob) throw new Error('Unable to generate pass image')
      const file = new File([blob], `${member.member_code}-pass.png`, { type: 'image/png' })

      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({
          title: `${gymName} Pass — ${member.full_name}`,
          text: `${member.full_name} (${member.member_code}) Digital Membership Pass`,
          files: [file],
        })
        toast.success('Digital pass shared')
      } else {
        await handleDownload()
      }
    } catch (err) {
      if (!(err instanceof Error && err.name === 'AbortError')) {
        toast.error('Unable to share pass; downloaded instead')
      }
    } finally {
      setIsExporting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Digital Membership Pass</DialogTitle>
          <DialogDescription>
            Present this QR pass at the WARRIOR FIT Check-In Station.
          </DialogDescription>
        </DialogHeader>

        <div
          ref={passRef}
          className="rounded-xl border border-zinc-800 bg-zinc-950 p-5 text-zinc-50 space-y-4"
        >
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <SpartanMark className="h-7 w-7" />
              <div>
                <p className="text-xs font-bold tracking-wide text-zinc-100">{gymName}</p>
                <p className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  Warrior Access Pass
                </p>
              </div>
            </div>
            <StatusBadge status={statusSummary.status} />
          </div>

          <div className="flex items-center gap-3 pt-1">
            <MemberAvatar
              fullName={member.full_name}
              photoPath={member.photo_path}
              className="h-14 w-14 border-zinc-700"
            />
            <div className="min-w-0">
              <p className="font-semibold text-base text-white truncate">{member.full_name}</p>
              <p className="font-mono text-xs text-emerald-400">{member.member_code}</p>
              <p className="text-xs text-zinc-400 mt-0.5">
                {planName} &middot; {member.batch_timing}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg bg-zinc-900/90 border border-zinc-800 p-3">
            <div className="space-y-1 text-xs">
              <div>
                <span className="text-zinc-400">Valid Until: </span>
                <span className="font-medium text-zinc-100">
                  {format(parseISO(member.end_date), 'dd MMM yyyy')}
                </span>
              </div>
              <div>
                <span className="text-zinc-400">Blood Group: </span>
                <span className="font-medium text-zinc-100">{member.blood_group}</span>
              </div>
              <div>
                <span className="text-zinc-400">Phone: </span>
                <span className="font-medium text-zinc-100">{member.phone_number}</span>
              </div>
            </div>
            {qrDataUrl && (
              <img
                src={qrDataUrl}
                alt={`QR Pass for ${member.member_code}`}
                className="h-24 w-24 rounded-md bg-white p-1 shrink-0"
              />
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={handleDownload} disabled={isExporting}>
            <Download className="mr-1.5 h-4 w-4" />
            Save Image
          </Button>
          <Button onClick={handleShare} disabled={isExporting}>
            <Share2 className="mr-1.5 h-4 w-4" />
            Share Pass
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
